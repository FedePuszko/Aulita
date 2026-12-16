// Pruebas del ingreso del servidor con una base y un Auth simulados (sin red).
// Ejecutar: node --test supabase/tests/   (Node 22.18 o más nuevo)
import test from "node:test";
import assert from "node:assert/strict";
import { manejar } from "../functions/ingreso/manejador.ts";
import { derivarPassword, esPinValido, pinTemporal, hashIp, esApodo, esCodigo } from "../functions/ingreso/logica.ts";

const SECRETO = "s".repeat(40);
const PROFE = "11111111-1111-4111-8111-111111111111";

function mundo() {
  const m = {
    usuarios: new Map(),        // uid -> {email, password}
    estudiantes: new Map(),     // uid -> {apodo, intentos, vence}
    sesionesCerradas: [],
    limite: new Map(),
    falla: {},                  // para forzar errores: {crearUsuario:true, ...}
    log: [],
  };
  const CODIGO = "ABCD-1234";
  const deps = {
    secreto: SECRETO, dominio: "x.invalid", origenPermitido: "https://app.example",
    async rpc(n, a) {
      m.log.push(n);
      if (n === "srv_limite_ip") {
        if (m.falla.limite) return { data: null, error: { message: "caída" } };
        const k = a.p_hash + a.p_accion; const c = (m.limite.get(k) ?? 0) + 1; m.limite.set(k, c);
        return { data: c <= a.p_max, error: null };
      }
      if (n === "srv_anotar") {
        if (a.p_codigo.toUpperCase() !== CODIGO) return { data: null, error: { message: "Código inválido o vencido" } };
        if ([...m.estudiantes.values()].some((e) => e.apodo.toLowerCase() === a.p_apodo.toLowerCase())) return { data: null, error: { message: "dup", code: "23505" } };
        m.estudiantes.set(a.p_usuario, { apodo: a.p_apodo, intentos: 0, vence: null });
        return { data: null, error: null };
      }
      if (n === "srv_iniciar_ingreso") {
        if (a.p_codigo.toUpperCase() !== CODIGO) return { data: null, error: null };
        for (const [uid, e] of m.estudiantes) if (e.apodo.toLowerCase() === a.p_apodo.toLowerCase()) {
          if (e.intentos >= 5 || (e.vence && e.vence < Date.now())) return { data: null, error: null };
          e.intentos++; return { data: uid, error: null };
        }
        return { data: null, error: null };
      }
      if (n === "srv_ingreso_correcto") { m.estudiantes.get(a.p_usuario).intentos = 0; return { data: null, error: null }; }
      if (n === "srv_estado_acceso") { const e = m.estudiantes.get(a.p_usuario); return { data: !!(e?.vence && e.vence > Date.now()), error: null }; }
      if (n === "srv_pin_elegido") {
        const e = m.estudiantes.get(a.p_usuario);
        if (!(e?.vence && e.vence > Date.now())) return { data: null, error: { message: "No hay un PIN temporal vigente" } };
        e.vence = null; return { data: null, error: null };
      }
      if (n === "srv_cerrar_sesiones") { m.sesionesCerradas.push(a.p_usuario); return { data: null, error: null }; }
      throw new Error("rpc inesperada " + n);
    },
    async rpcComo(jwt, n, a) {
      if (n !== "autorizar_pin_nuevo" || jwt !== "jwt-profe" || !m.estudiantes.has(a.p_estudiante)) return { data: null, error: { message: "Sin permiso" } };
      const e = m.estudiantes.get(a.p_estudiante); e.intentos = 0; e.vence = Date.now() + 24 * 3600e3;
      return { data: null, error: null };
    },
    async crearUsuario(id, email, password) { if (m.falla.crearUsuario) return { error: "x" }; m.usuarios.set(id, { email, password }); return { error: null }; },
    async borrarUsuario(id) { m.usuarios.delete(id); },
    async cambiarPassword(id, password) { if (m.falla.cambiarPassword) return { error: "x" }; m.usuarios.get(id).password = password; return { error: null }; },
    async iniciarSesion(email, password) {
      for (const [id, u] of m.usuarios) if (u.email === email && u.password === password) return { access_token: "jwt-" + id, refresh_token: "r", expires_in: 3600 };
      return null;
    },
    async usuarioDeToken(jwt) { const id = jwt.startsWith("jwt-") ? jwt.slice(4) : null; return id && m.usuarios.has(id) ? id : null; },
  };
  return { m, deps };
}
const pedir = (deps, cuerpo, { jwt, metodo = "POST", ip = "1.2.3.4", crudo } = {}) =>
  manejar(new Request("https://f.example/ingreso", {
    method: metodo,
    headers: { "x-forwarded-for": ip, ...(jwt ? { authorization: "Bearer " + jwt } : {}) },
    body: metodo === "POST" ? (crudo ?? JSON.stringify(cuerpo)) : undefined,
  }), deps);
const j = async (r) => ({ estado: r.status, ...(await r.json()) });
const alta = (deps, apodo = "Luna", pin = "4821", codigo = "abcd-1234") => pedir(deps, { accion: "alta", codigo, apodo, pin }).then(j);
const entrar = (deps, apodo = "Luna", pin = "4821", ip) => pedir(deps, { accion: "entrar", codigo: "ABCD-1234", apodo, pin }, { ip }).then(j);

test("validaciones puras", async () => {
  for (const p of ["0000", "1111", "1234", "4321", "2345", "abcd", "123", "12345", "", null, 1234]) assert.equal(esPinValido(p), false, String(p));
  for (const p of ["4821", "1357", "0042", "1243"]) assert.equal(esPinValido(p), true, p);
  assert.equal(esApodo("Ñandú_9"), true); assert.equal(esApodo("ab"), false); assert.equal(esApodo("a b c"), false); assert.equal(esApodo("x".repeat(21)), false);
  assert.equal(esCodigo("ABCD-1234"), true); assert.equal(esCodigo("a;drop"), false);
  for (let i = 0; i < 3000; i++) assert.ok(esPinValido(pinTemporal()));
  const a = await derivarPassword(SECRETO, "u1", "4821");
  assert.equal(a, await derivarPassword(SECRETO, "u1", "4821"));
  assert.notEqual(a, await derivarPassword(SECRETO, "u2", "4821"));
  assert.notEqual(a, await derivarPassword(SECRETO, "u1", "4822"));
  assert.notEqual(a, await derivarPassword("t".repeat(40), "u1", "4821"));
  assert.ok(a.length >= 40 && !a.includes("4821"));
  assert.ok(!(await hashIp(SECRETO, "1.2.3.4")).includes("1.2.3.4"));
});

test("alta correcta crea cuenta y estudiante; la contraseña no es el PIN", async () => {
  const { m, deps } = mundo();
  const r = await alta(deps);
  assert.equal(r.estado, 201);
  assert.equal(m.usuarios.size, 1); assert.equal(m.estudiantes.size, 1);
  const [uid, u] = [...m.usuarios][0];
  assert.equal(u.email, `${uid}@x.invalid`);
  assert.notEqual(u.password, "4821");
});
test("alta: código inválido no deja cuenta suelta", async () => {
  const { m, deps } = mundo();
  const r = await alta(deps, "Luna", "4821", "ZZZZ-9999");
  assert.equal(r.estado, 400); assert.match(r.error, /Código inválido/);
  assert.equal(m.usuarios.size, 0);
});
test("alta: apodo repetido (sin importar mayúsculas) da 409 y no deja cuenta suelta", async () => {
  const { m, deps } = mundo();
  await alta(deps, "Luna");
  const r = await alta(deps, "LUNA", "5927");
  assert.equal(r.estado, 409); assert.equal(m.usuarios.size, 1);
});
test("alta: datos mal formados se rechazan antes de tocar nada", async () => {
  const { m, deps } = mundo();
  for (const c of [{ apodo: "ab" }, { apodo: "Lu na" }, { pin: "0000" }, { pin: "12" }, { pin: 4821 }, { codigo: "'; drop" }, { codigo: 5 }]) {
    const r = await pedir(deps, { accion: "alta", codigo: "ABCD-1234", apodo: "Luna", pin: "4821", ...c }).then(j);
    assert.equal(r.estado, 400, JSON.stringify(c));
  }
  assert.equal(m.usuarios.size, 0);
  assert.ok(!m.log.includes("srv_anotar"));
});
test("alta: si falla Auth no se anota al estudiante", async () => {
  const { m, deps } = mundo(); m.falla.crearUsuario = true;
  assert.equal((await alta(deps)).estado, 500); assert.equal(m.estudiantes.size, 0);
});

test("entrar: PIN correcto devuelve sesión y reinicia el contador", async () => {
  const { m, deps } = mundo(); await alta(deps);
  assert.equal((await entrar(deps, "Luna", "1357")).estado, 401);
  const r = await entrar(deps);
  assert.equal(r.estado, 200); assert.ok(r.sesion.access_token); assert.equal(r.debe_elegir_pin, false);
  assert.equal([...m.estudiantes.values()][0].intentos, 0);
});
test("entrar: todos los fallos dicen exactamente lo mismo (no revela qué apodos existen)", async () => {
  const { deps } = mundo(); await alta(deps);
  const a = await entrar(deps, "Luna", "1357"), b = await entrar(deps, "Nadie", "4821"), c = await entrar(deps, "Luna", "abc");
  const d = await pedir(deps, { accion: "entrar", codigo: "XXXX-0000", apodo: "Luna", pin: "4821" }).then(j);
  for (const x of [a, b, c, d]) assert.deepEqual(x, a);
});
test("entrar: a los 5 intentos fallidos se bloquea, incluso con el PIN correcto", async () => {
  const { deps } = mundo(); await alta(deps);
  for (let i = 0; i < 5; i++) assert.equal((await entrar(deps, "Luna", "1357")).estado, 401);
  assert.equal((await entrar(deps, "Luna", "4821")).estado, 401);
});
test("entrar: los intentos se cuentan aunque los pedidos vengan juntos", async () => {
  const { m, deps } = mundo(); await alta(deps);
  await Promise.all(Array.from({ length: 8 }, () => entrar(deps, "Luna", "1357")));
  assert.equal([...m.estudiantes.values()][0].intentos, 5);
  assert.equal((await entrar(deps, "Luna", "4821")).estado, 401);
});
test("entrar: pedido con PIN mal formado no gasta intentos", async () => {
  const { m, deps } = mundo(); await alta(deps);
  await entrar(deps, "Luna", "abc");
  assert.equal([...m.estudiantes.values()][0].intentos, 0);
});

test("reiniciar PIN: el profe autoriza, el estudiante entra con el temporal y elige uno propio", async () => {
  const { m, deps } = mundo(); await alta(deps);
  const uid = [...m.estudiantes.keys()][0];
  const r = await pedir(deps, { accion: "reiniciar_pin", estudiante_id: uid }, { jwt: "jwt-profe" }).then(j);
  assert.equal(r.estado, 200); assert.match(r.pin_temporal, /^\d{4}$/); assert.deepEqual(m.sesionesCerradas, [uid]);
  assert.equal((await entrar(deps, "Luna", "4821")).estado, 401, "el PIN viejo ya no sirve");
  const e = await entrar(deps, "Luna", r.pin_temporal);
  assert.equal(e.estado, 200); assert.equal(e.debe_elegir_pin, true);
  // PIN actual incorrecto, igual al temporal, trivial
  assert.equal((await pedir(deps, { accion: "cambiar_pin", pin_actual: "1357", pin_nuevo: "2468" }, { jwt: e.sesion.access_token }).then(j)).estado, 401);
  assert.equal((await pedir(deps, { accion: "cambiar_pin", pin_actual: r.pin_temporal, pin_nuevo: r.pin_temporal }, { jwt: e.sesion.access_token }).then(j)).estado, 400);
  assert.equal((await pedir(deps, { accion: "cambiar_pin", pin_actual: r.pin_temporal, pin_nuevo: "1234" }, { jwt: e.sesion.access_token }).then(j)).estado, 400);
  const c = await pedir(deps, { accion: "cambiar_pin", pin_actual: r.pin_temporal, pin_nuevo: "7391" }, { jwt: e.sesion.access_token }).then(j);
  assert.equal(c.estado, 200); assert.ok(c.sesion.access_token);
  assert.equal((await entrar(deps, "Luna", r.pin_temporal)).estado, 401, "el temporal ya no sirve");
  const f = await entrar(deps, "Luna", "7391");
  assert.equal(f.estado, 200); assert.equal(f.debe_elegir_pin, false);
});
test("cambiar PIN: sin PIN temporal vigente no se puede (aunque sepa el actual)", async () => {
  const { deps } = mundo(); await alta(deps);
  const e = await entrar(deps);
  const r = await pedir(deps, { accion: "cambiar_pin", pin_actual: "4821", pin_nuevo: "7391" }, { jwt: e.sesion.access_token }).then(j);
  assert.equal(r.estado, 403);
  assert.equal((await entrar(deps, "Luna", "4821")).estado, 200);
});
test("cambiar PIN: sin sesión o con sesión falsa da 401", async () => {
  const { deps } = mundo();
  assert.equal((await pedir(deps, { accion: "cambiar_pin", pin_actual: "4821", pin_nuevo: "7391" }).then(j)).estado, 401);
  assert.equal((await pedir(deps, { accion: "cambiar_pin", pin_actual: "4821", pin_nuevo: "7391" }, { jwt: "jwt-falso" }).then(j)).estado, 401);
});
test("cambiar PIN: si el temporal vence justo ahora, queda todo como estaba", async () => {
  const { m, deps } = mundo(); await alta(deps);
  const uid = [...m.estudiantes.keys()][0];
  const r = await pedir(deps, { accion: "reiniciar_pin", estudiante_id: uid }, { jwt: "jwt-profe" }).then(j);
  const e = await entrar(deps, "Luna", r.pin_temporal);
  const original = deps.rpc; let primera = true;
  deps.rpc = async (n, a) => (n === "srv_pin_elegido" ? { data: null, error: { message: "vencido" } } : original(n, a));
  const c = await pedir(deps, { accion: "cambiar_pin", pin_actual: r.pin_temporal, pin_nuevo: "7391" }, { jwt: e.sesion.access_token }).then(j);
  deps.rpc = original;
  assert.equal(c.estado, 403);
  assert.equal(m.usuarios.get(uid).password, await derivarPassword(SECRETO, uid, r.pin_temporal));
});
test("reiniciar PIN: solo un profe autorizado; un estudiante, sin sesión o con datos raros no", async () => {
  const { m, deps } = mundo(); await alta(deps); await alta(deps, "Sol", "5927");
  const [u1, u2] = [...m.estudiantes.keys()];
  const antes = m.usuarios.get(u2).password;
  assert.equal((await pedir(deps, { accion: "reiniciar_pin", estudiante_id: u2 }, { jwt: "jwt-" + u1 }).then(j)).estado, 403);
  assert.equal((await pedir(deps, { accion: "reiniciar_pin", estudiante_id: u2 }, { jwt: "jwt-otro-profe" }).then(j)).estado, 403);
  assert.equal((await pedir(deps, { accion: "reiniciar_pin", estudiante_id: u2 }).then(j)).estado, 401);
  assert.equal((await pedir(deps, { accion: "reiniciar_pin", estudiante_id: "no-uuid" }, { jwt: "jwt-profe" }).then(j)).estado, 400);
  assert.equal((await pedir(deps, { accion: "reiniciar_pin", estudiante_id: PROFE }, { jwt: "jwt-profe" }).then(j)).estado, 403);
  assert.equal(m.usuarios.get(u2).password, antes); assert.deepEqual(m.sesionesCerradas, []);
});
test("reiniciar PIN: la respuesta no se guarda en caché", async () => {
  const { m, deps } = mundo(); await alta(deps);
  const r = await pedir(deps, { accion: "reiniciar_pin", estudiante_id: [...m.estudiantes.keys()][0] }, { jwt: "jwt-profe" });
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("límite por IP: pasado el tope responde 429; otra IP sigue bien; si no se puede contar, no atiende", async () => {
  const { m, deps } = mundo();
  let ultimo;
  for (let i = 0; i < 101; i++) ultimo = await entrar(deps, "Nadie", "4821", "9.9.9.9");
  assert.equal(ultimo.estado, 429);
  assert.equal((await entrar(deps, "Nadie", "4821", "8.8.8.8")).estado, 401);
  m.falla.limite = true;
  assert.equal((await entrar(deps, "Nadie", "4821", "7.7.7.7")).estado, 503);
});
test("pedidos raros: método, JSON, tamaño, acción y CORS", async () => {
  const { deps } = mundo();
  assert.equal((await pedir(deps, null, { metodo: "GET" })).status, 405);
  assert.equal((await pedir(deps, null, { crudo: "{no es json" })).status, 400);
  assert.equal((await pedir(deps, null, { crudo: "[1,2]" })).status, 400);
  assert.equal((await pedir(deps, null, { crudo: JSON.stringify({ accion: "x".repeat(3000) }) })).status, 413);
  assert.equal((await pedir(deps, { accion: "borrar_todo" })).status, 400);
  assert.equal((await pedir(deps, { accion: "constructor" })).status, 400);
  const o = await pedir(deps, null, { metodo: "OPTIONS" });
  assert.equal(o.status, 204); assert.equal(o.headers.get("access-control-allow-origin"), "https://app.example");
});

test("CORS con varios orígenes: responde con el que pide si está en la lista, y si no con el primero", async () => {
  const { deps } = mundo();
  deps.origenPermitido = "https://app.example, http://localhost:5173";
  const con = (origin) => manejar(new Request("https://f.example/ingreso", { method: "OPTIONS", headers: origin ? { origin } : {} }), deps);
  assert.equal((await con("http://localhost:5173")).headers.get("access-control-allow-origin"), "http://localhost:5173");
  assert.equal((await con("https://app.example")).headers.get("access-control-allow-origin"), "https://app.example");
  assert.equal((await con("https://malo.example")).headers.get("access-control-allow-origin"), "https://app.example");
  assert.equal((await con(null)).headers.get("access-control-allow-origin"), "https://app.example");
  deps.origenPermitido = "*";
  assert.equal((await con("https://x.example")).headers.get("access-control-allow-origin"), "*");
});

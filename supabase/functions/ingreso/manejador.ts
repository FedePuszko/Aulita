// Manejador del ingreso. Recibe sus dependencias (base, Auth) por parámetro: así se prueba sin red.
import { derivarPassword, emailDe, esApodo, esCodigo, esPinValido, esUuid, hashIp, pinTemporal } from "./logica.ts";

export type Sesion = { access_token: string; refresh_token: string; expires_in: number };
type Resp<T = unknown> = Promise<{ data: T | null; error: { message: string; code?: string } | null }>;

export interface Deps {
  secreto: string;
  dominio: string;          // dominio de los correos internos (nadie los lee, no se envía nada)
  origenPermitido: string;  // para CORS
  rpc(nombre: string, args: Record<string, unknown>): Resp;                   // con service_role
  rpcComo(jwt: string, nombre: string, args: Record<string, unknown>): Resp;  // con la sesión de quien llama
  crearUsuario(id: string, email: string, password: string): Promise<{ error: unknown }>;
  borrarUsuario(id: string): Promise<void>;
  cambiarPassword(id: string, password: string): Promise<{ error: unknown }>;
  iniciarSesion(email: string, password: string): Promise<Sesion | null>;
  usuarioDeToken(jwt: string): Promise<string | null>;
}

// Límites por IP y por ventana de 10 minutos. Una escuela entera puede compartir una IP: no se achican de más.
// Lo que frena de verdad el adivinar PINs es el bloqueo por cuenta (5 intentos), no este límite.
const LIMITES: Record<string, number> = { alta: 40, entrar: 100, cambiar_pin: 30, reiniciar_pin: 30 };
const VENTANA_SEG = 600;
const MAX_CUERPO = 2000;

const MSG_ENTRAR = "Datos incorrectos o cuenta bloqueada. Si seguís con problemas, avisale a tu profe.";

export async function manejar(req: Request, d: Deps): Promise<Response> {
  // ORIGEN_PERMITIDO puede ser uno solo, "*" o varios separados por coma (p. ej. el sitio publicado y localhost para probar).
  const lista = d.origenPermitido.split(",").map((s) => s.trim()).filter(Boolean);
  const origen = req.headers.get("Origin") ?? "";
  const permitido = lista.length <= 1 ? (lista[0] ?? "*") : lista.includes(origen) ? origen : lista[0];
  const cabeceras: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": permitido,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const responder = (estado: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras });
  const fallo = (estado: number, mensaje: string) => responder(estado, { error: mensaje });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  if (req.method !== "POST") return fallo(405, "Método no permitido");

  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return fallo(413, "Pedido demasiado grande");
  let b: Record<string, unknown>;
  try {
    const j = JSON.parse(texto);
    if (typeof j !== "object" || j === null || Array.isArray(j)) throw 0;
    b = j;
  } catch {
    return fallo(400, "Pedido inválido");
  }
  const accion = b.accion;
  if (typeof accion !== "string" || !Object.hasOwn(LIMITES, accion)) return fallo(400, "Acción desconocida");

  // Límite por IP (falla cerrado: si no se puede contar, no se atiende).
  const ip = (req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "desconocida").trim();
  const lim = await d.rpc("srv_limite_ip", { p_hash: await hashIp(d.secreto, ip), p_accion: accion, p_max: LIMITES[accion], p_ventana_seg: VENTANA_SEG });
  if (lim.error) return fallo(503, "Servicio no disponible, probá en un rato");
  if (lim.data !== true) return fallo(429, "Demasiados intentos. Esperá unos minutos.");

  const jwt = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";

  switch (accion) {
    // ───────── Alta: código del curso + apodo + PIN. Queda pendiente hasta que el profe la apruebe.
    case "alta": {
      if (!esCodigo(b.codigo)) return fallo(400, "Revisá el código del curso");
      if (!esApodo(b.apodo)) return fallo(400, "El apodo tiene de 3 a 20 letras, números, _ o -");
      if (!esPinValido(b.pin)) return fallo(400, "El PIN son 4 números y no puede ser algo obvio (0000, 1234…)");
      const uid = crypto.randomUUID();
      const pw = await derivarPassword(d.secreto, uid, b.pin);
      const c = await d.crearUsuario(uid, emailDe(uid, d.dominio), pw);
      if (c.error) return fallo(500, "No se pudo crear la cuenta");
      const r = await d.rpc("srv_anotar", { p_usuario: uid, p_codigo: b.codigo, p_apodo: b.apodo });
      if (r.error) {
        await d.borrarUsuario(uid);   // no queda una cuenta suelta sin estudiante
        if (r.error.code === "23505") return fallo(409, "Ese apodo ya está en uso en este curso");
        if (/Código inválido/.test(r.error.message)) return fallo(400, "Código inválido o vencido");
        return fallo(500, "No se pudo crear la cuenta");
      }
      return responder(201, { ok: true, mensaje: "Listo. Tu profe tiene que aprobar tu ingreso." });
    }

    // ───────── Entrar: el intento se cuenta ANTES de probar el PIN. Todos los fallos dicen lo mismo.
    case "entrar": {
      if (!esCodigo(b.codigo) || !esApodo(b.apodo) || !esPinValido(b.pin)) return fallo(401, MSG_ENTRAR);
      const ini = await d.rpc("srv_iniciar_ingreso", { p_codigo: b.codigo, p_apodo: b.apodo });
      if (ini.error) return fallo(503, "Servicio no disponible, probá en un rato");
      const uid = ini.data;
      if (!esUuid(uid)) return fallo(401, MSG_ENTRAR);
      const sesion = await d.iniciarSesion(emailDe(uid, d.dominio), await derivarPassword(d.secreto, uid, b.pin));
      if (!sesion) return fallo(401, MSG_ENTRAR);
      await d.rpc("srv_ingreso_correcto", { p_usuario: uid });
      const debe = await d.rpc("srv_estado_acceso", { p_usuario: uid });
      return responder(200, { sesion, debe_elegir_pin: debe.data === true });
    }

    // ───────── Elegir PIN propio (después de entrar con un PIN temporal).
    case "cambiar_pin": {
      const uid = jwt ? await d.usuarioDeToken(jwt) : null;
      if (!uid) return fallo(401, "Sesión inválida");
      if (!esPinValido(b.pin_actual) || !esPinValido(b.pin_nuevo)) return fallo(400, "El PIN son 4 números y no puede ser algo obvio");
      if (b.pin_actual === b.pin_nuevo) return fallo(400, "Elegí un PIN distinto del temporal");
      const debe = await d.rpc("srv_estado_acceso", { p_usuario: uid });
      if (debe.data !== true) return fallo(403, "No hay un PIN temporal vigente");
      const pwViejo = await derivarPassword(d.secreto, uid, b.pin_actual);
      if (!(await d.iniciarSesion(emailDe(uid, d.dominio), pwViejo))) return fallo(401, "El PIN temporal no es correcto");
      const pwNuevo = await derivarPassword(d.secreto, uid, b.pin_nuevo);
      if ((await d.cambiarPassword(uid, pwNuevo)).error) return fallo(500, "No se pudo cambiar el PIN");
      const fin = await d.rpc("srv_pin_elegido", { p_usuario: uid });
      if (fin.error) {              // el temporal venció justo ahora: se deja todo como estaba
        await d.cambiarPassword(uid, pwViejo);
        return fallo(403, "El PIN temporal venció. Pedile uno nuevo a tu profe.");
      }
      await d.rpc("srv_cerrar_sesiones", { p_usuario: uid });
      const sesion = await d.iniciarSesion(emailDe(uid, d.dominio), pwNuevo);
      if (!sesion) return fallo(500, "PIN cambiado. Entrá de nuevo con el PIN nuevo.");
      return responder(200, { ok: true, sesion });
    }

    // ───────── Reiniciar el PIN de un estudiante (lo pide el profe, con su sesión y segundo factor).
    case "reiniciar_pin": {
      if (!jwt) return fallo(401, "Sesión inválida");
      if (!esUuid(b.estudiante_id)) return fallo(400, "Estudiante inválido");
      // La base decide si puede: profe activo, con segundo factor y de ese estudiante.
      const aut = await d.rpcComo(jwt, "autorizar_pin_nuevo", { p_estudiante: b.estudiante_id });
      if (aut.error) return fallo(403, "No tenés permiso para reiniciar ese PIN");
      const pin = pinTemporal();
      const cambio = await d.cambiarPassword(b.estudiante_id, await derivarPassword(d.secreto, b.estudiante_id, pin));
      if (cambio.error) return fallo(500, "No se pudo reiniciar el PIN. Probá de nuevo.");
      await d.rpc("srv_cerrar_sesiones", { p_usuario: b.estudiante_id });
      return responder(200, { pin_temporal: pin, vence_en_horas: 24 });
    }
  }
  return fallo(400, "Acción desconocida");
}

// Pruebas del envío de avisos al celular con base y servicio push simulados (sin red).
// Ejecutar: node --test supabase/tests/   (Node 22.18 o más nuevo)
import test from "node:test";
import assert from "node:assert/strict";
import { manejar } from "../functions/enviar-push/manejador.ts";

const EST = "22222222-2222-4222-8222-222222222222";
const SECRETO = "w".repeat(32);
function mundo(subs, estados = {}) {
  const m = { quitadas: [], enviadas: [], rpcs: [] };
  m.deps = {
    secretoWebhook: SECRETO,
    rpc: async (n, a) => {
      m.rpcs.push(n);
      if (n === "srv_suscripciones") return { data: subs, error: null };
      if (n === "srv_quitar_suscripcion") { m.quitadas.push(a.p_endpoint); return { data: null, error: null }; }
      return { data: null, error: { message: "?" } };
    },
    enviar: async (s, carga) => { m.enviadas.push({ s, carga }); return { estado: estados[s.endpoint] ?? 201 }; },
  };
  return m;
}
const pedido = (cuerpo, { secreto = SECRETO, metodo = "POST" } = {}) =>
  new Request("https://x.test/enviar-push", { method: metodo, headers: { "x-webhook-secret": secreto }, body: metodo === "POST" ? JSON.stringify(cuerpo) : undefined });
const nuevo = (r = {}) => ({ type: "INSERT", table: "notificaciones", record: { estudiante_id: EST, titulo: "Nueva tarea", detalle: "Nota: 9", ...r } });
const sub = (n) => ({ endpoint: `https://push.test/${n}`, p256dh: "p", auth: "a" });

test("sin secreto o con secreto incorrecto: 401 y no toca la base", async () => {
  const m = mundo([sub(1)]);
  assert.equal((await manejar(pedido(nuevo(), { secreto: "" }), m.deps)).status, 401);
  assert.equal((await manejar(pedido(nuevo(), { secreto: "x".repeat(32) }), m.deps)).status, 401);
  assert.equal(m.rpcs.length, 0);
});
test("solo acepta POST", async () => {
  assert.equal((await manejar(pedido(null, { metodo: "GET" }), mundo([]).deps)).status, 405);
});
test("pedidos mal formados: 400", async () => {
  const m = mundo([sub(1)]);
  for (const c of [{}, nuevo({ estudiante_id: "no-uuid" }), { ...nuevo(), type: "DELETE" }, { ...nuevo(), table: "otra" }]) {
    assert.equal((await manejar(pedido(c), m.deps)).status, 400);
  }
  const r = await manejar(new Request("https://x.test", { method: "POST", headers: { "x-webhook-secret": SECRETO }, body: "{no" }), m.deps);
  assert.equal(r.status, 400);
  assert.equal(m.enviadas.length, 0);
});
test("manda solo el título: nunca el detalle", async () => {
  const m = mundo([sub(1), sub(2)]);
  const r = await manejar(pedido(nuevo()), m.deps);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { enviados: 2, quitados: 0 });
  for (const e of m.enviadas) { assert.deepEqual(JSON.parse(e.carga), { titulo: "Nueva tarea" }); assert.ok(!e.carga.includes("Nota")); }
});
test("404 y 410 quitan la suscripción; otros fallos no", async () => {
  const m = mundo([sub(1), sub(2), sub(3)], { "https://push.test/1": 410, "https://push.test/2": 404, "https://push.test/3": 500 });
  const r = await manejar(pedido(nuevo()), m.deps);
  assert.deepEqual(await r.json(), { enviados: 0, quitados: 2 });
  assert.deepEqual(m.quitadas.sort(), ["https://push.test/1", "https://push.test/2"]);
});
test("un dispositivo que explota no frena a los demás", async () => {
  const m = mundo([sub(1), sub(2)]);
  const orig = m.deps.enviar;
  m.deps.enviar = async (s, c) => { if (s.endpoint.endsWith("1")) throw new Error("red"); return orig(s, c); };
  assert.deepEqual(await (await manejar(pedido(nuevo()), m.deps)).json(), { enviados: 1, quitados: 0 });
});
test("ignora endpoints que no son https", async () => {
  const m = mundo([{ endpoint: "http://malo.test/x", p256dh: "p", auth: "a" }]);
  assert.deepEqual(await (await manejar(pedido(nuevo()), m.deps)).json(), { enviados: 0, quitados: 0 });
  assert.equal(m.enviadas.length, 0);
});
test("error de la base: 500", async () => {
  const m = mundo([]); m.deps.rpc = async () => ({ data: null, error: { message: "x" } });
  assert.equal((await manejar(pedido(nuevo()), m.deps)).status, 500);
});

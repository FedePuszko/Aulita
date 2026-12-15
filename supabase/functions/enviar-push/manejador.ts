// Manejador de avisos al celular. Recibe sus dependencias por parámetro: se prueba sin red.
// Lo llama un Database Webhook de Supabase (insert en public.notificaciones) con un encabezado secreto.
export type Suscripcion = { endpoint: string; p256dh: string; auth: string };
type Resp<T = unknown> = Promise<{ data: T | null; error: { message: string } | null }>;
export interface Deps {
  secretoWebhook: string;
  rpc(nombre: string, args: Record<string, unknown>): Resp;
  enviar(s: Suscripcion, carga: string): Promise<{ estado: number }>; // estado HTTP del servicio push
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CUERPO = 20000;

function igualesSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function manejar(req: Request, d: Deps): Promise<Response> {
  const json = (estado: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  if (req.method !== "POST") return json(405, { error: "Método no permitido" });
  const dado = req.headers.get("x-webhook-secret") ?? "";
  if (!d.secretoWebhook || !igualesSeguro(dado, d.secretoWebhook)) return json(401, { error: "No autorizado" });
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return json(413, { error: "Pedido muy grande" });
  let b: { type?: string; table?: string; record?: { estudiante_id?: unknown; titulo?: unknown } };
  try { b = JSON.parse(texto); } catch { return json(400, { error: "Pedido inválido" }); }
  const est = b.record?.estudiante_id;
  if (b.type !== "INSERT" || b.table !== "notificaciones" || typeof est !== "string" || !UUID.test(est)) return json(400, { error: "Pedido inválido" });
  // Solo el título (corto y genérico). Nunca el detalle ni notas.
  const titulo = typeof b.record?.titulo === "string" ? b.record.titulo.slice(0, 100) : "Tenés un aviso nuevo";

  const r = await d.rpc("srv_suscripciones", { p_estudiante: est });
  if (r.error) return json(500, { error: "No se pudo leer las suscripciones" });
  const subs = (Array.isArray(r.data) ? r.data : []) as Suscripcion[];
  const carga = JSON.stringify({ titulo });
  let enviados = 0, quitados = 0;
  for (const s of subs) {
    if (typeof s.endpoint !== "string" || !s.endpoint.startsWith("https://")) continue;
    try {
      const x = await d.enviar(s, carga);
      if (x.estado === 404 || x.estado === 410) { await d.rpc("srv_quitar_suscripcion", { p_endpoint: s.endpoint }); quitados++; }
      else if (x.estado >= 200 && x.estado < 300) enviados++;
    } catch { /* un dispositivo caído no frena a los demás */ }
  }
  return json(200, { enviados, quitados });
}

// Cliente de la Edge Function "ingreso". Recibe fetch por parámetro para poder probarlo sin red.
export type Sesion = { access_token: string; refresh_token: string; expires_in: number };
export type Resultado<T> = { ok: true; data: T } | { ok: false; estado: number; error: string };

export interface Config { url: string; claveAnon: string; fetch?: typeof fetch }

async function llamar<T>(c: Config, cuerpo: Record<string, unknown>, jwt?: string): Promise<Resultado<T>> {
  try {
    const r = await (c.fetch ?? fetch)(`${c.url}/functions/v1/ingreso`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: c.claveAnon, Authorization: `Bearer ${jwt ?? c.claveAnon}` },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: j as T };
    return { ok: false, estado: r.status, error: typeof j.error === "string" ? j.error : "Algo salió mal. Probá de nuevo." };
  } catch {
    return { ok: false, estado: 0, error: "No hay conexión. Revisá tu internet y probá de nuevo." };
  }
}

export const anotarse = (c: Config, d: { codigo: string; apodo: string; pin: string }) =>
  llamar<{ ok: true; mensaje: string }>(c, { accion: "alta", ...d });
export const entrar = (c: Config, d: { codigo: string; apodo: string; pin: string }) =>
  llamar<{ sesion: Sesion; debe_elegir_pin: boolean }>(c, { accion: "entrar", ...d });
export const cambiarPin = (c: Config, jwt: string, d: { pin_actual: string; pin_nuevo: string }) =>
  llamar<{ ok: true; sesion: Sesion }>(c, { accion: "cambiar_pin", ...d }, jwt);
export const reiniciarPin = (c: Config, jwt: string, estudiante_id: string) =>
  llamar<{ pin_temporal: string; vence_en_horas: number }>(c, { accion: "reiniciar_pin", estudiante_id }, jwt);

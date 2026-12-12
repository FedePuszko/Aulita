// Lógica pura del ingreso (sin red ni base): validaciones y derivación de la contraseña.
// Usa solo Web Crypto, así corre igual en Deno (Supabase) y en Node (pruebas).

const CODIGO = /^[A-Za-z0-9-]{4,20}$/;
// Mismo formato que la restricción de la tabla estudiantes.
const APODO = /^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_-]{3,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const esCodigo = (v: unknown): v is string => typeof v === "string" && CODIGO.test(v);
export const esApodo = (v: unknown): v is string => typeof v === "string" && APODO.test(v);
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// PIN de 4 dígitos. Se rechazan los más obvios: todos iguales (0000) y secuencias (1234, 4321).
export function esPinValido(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}$/.test(v)) return false;
  const d = [...v].map(Number);
  if (d.every((x) => x === d[0])) return false;
  const pasos = d.slice(1).map((x, i) => x - d[i]);
  if (pasos.every((p) => p === 1) || pasos.every((p) => p === -1)) return false;
  return true;
}

const enc = new TextEncoder();

async function hmac(secreto: string, mensaje: string): Promise<Uint8Array> {
  const clave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", clave, enc.encode(mensaje)));
}

const base64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export function exigirSecreto(secreto: string | undefined): string {
  if (!secreto || secreto.length < 32) throw new Error("PIN_SECRET debe tener al menos 32 caracteres");
  return secreto;
}

// La contraseña real de Supabase Auth: el PIN solo no sirve para probar contra la base.
export async function derivarPassword(secreto: string, uid: string, pin: string): Promise<string> {
  return base64url(await hmac(secreto, `pin:${uid}:${pin}`));
}

// La IP nunca se guarda: se convierte en un hash con el secreto.
export async function hashIp(secreto: string, ip: string): Promise<string> {
  return base64url(await hmac(secreto, `ip:${ip}`)).slice(0, 43);
}

export const emailDe = (uid: string, dominio: string) => `${uid}@${dominio}`;

// PIN temporal al azar, sin sesgo, que cumple las mismas reglas que un PIN propio.
export function pinTemporal(): string {
  for (;;) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    if (buf[0] >= 4294960000) continue; // descarta el tramo que sesgaría el resultado (múltiplo de 10000)
    const pin = String(buf[0] % 10000).padStart(4, "0");
    if (esPinValido(pin)) return pin;
  }
}

// Avisos al celular (Web Push). La clave pública del servidor (VAPID) va en VITE_VAPID_PUBLIC_KEY; la privada nunca sale del servidor.
import { rpcSeguro } from "./gamificacion";
import { supabase } from "./supabase";

// Falla al activar: "subscribe" (el navegador no pudo suscribir) o "guardar" (el servidor rechazó el dispositivo).
export class ErrorPush extends Error {
  constructor(public paso: "subscribe" | "guardar", detalle: string) { super(detalle); this.name = "ErrorPush"; }
}
export type EstadoPush = "no_soportado" | "sin_configurar" | "bloqueado" | "desactivado" | "activo";

export function claveVapid(): string { return (import.meta.env?.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? ""; }
export const soportaPush = () => typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;

export function claveABytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const aBase64Url = (buf: ArrayBuffer | null) => !buf ? "" : btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function estadoPush(clave = claveVapid()): Promise<EstadoPush> {
  if (!soportaPush()) return "no_soportado";
  if (!clave) return "sin_configurar";
  if (Notification.permission === "denied") return "bloqueado";
  try {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) && Notification.permission === "granted" ? "activo" : "desactivado";
  } catch { return "desactivado"; }
}

export async function activarPush(clave = claveVapid()): Promise<EstadoPush> {
  if (!soportaPush()) return "no_soportado";
  if (!clave) return "sin_configurar";
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "desactivado";
  const reg = await navigator.serviceWorker.ready;
  let sub: PushSubscription;
  try {
    sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(clave) as BufferSource }));
  } catch (e) {
    throw new ErrorPush("subscribe", `${(e as Error).name}: ${(e as Error).message}`);
  }
  let falla = "";
  try {
    const r = await supabase!.rpc("guardar_suscripcion", { p_endpoint: sub.endpoint, p_p256dh: aBase64Url(sub.getKey("p256dh")), p_auth: aBase64Url(sub.getKey("auth")) });
    if (r.error) falla = r.error.message;
  } catch (e) { falla = (e as Error).message; }
  if (falla) { await sub.unsubscribe().catch(() => false); throw new ErrorPush("guardar", falla); }
  return "activo";
}

export async function desactivarPush(): Promise<EstadoPush> {
  if (!soportaPush()) return "no_soportado";
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await rpcSeguro("borrar_suscripcion", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch { /* si falla, el servidor igual descarta suscripciones vencidas */ }
  return "desactivado";
}
export const TEXTO_PUSH: Record<EstadoPush, string> = {
  no_soportado: "Este navegador no permite avisos al celular. En iPhone, instalá primero la app en la pantalla de inicio.",
  sin_configurar: "Los avisos al celular todavía no están configurados en este servidor.",
  bloqueado: "Los avisos están bloqueados en este navegador. Activalos desde los permisos del sitio.",
  desactivado: "Los avisos al celular están apagados en este dispositivo.",
  activo: "Vas a recibir avisos al celular en este dispositivo.",
};

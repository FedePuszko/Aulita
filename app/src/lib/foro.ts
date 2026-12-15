// Reglas del foro: las mismas que aplica la base (priv.foro_prohibido). Se revisan acá para avisar antes de enviar.
export const MAX_FORO = 300;
const LINK = /(https?:|ftp:|www\.|:\/\/)/i;
const DOMINIO = /[a-z0-9-]+\.(com|net|org|ar|io|gg|me|ly|xyz|app|dev|co|tv|gov|edu|info|link|site)([^a-z0-9]|$)/i;
const CORREO = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const TELEFONO = /(\d[ .-]?){8,}/;

export function errorMensajeForo(texto: string): string | null {
  const t = texto.trim();
  if (!t) return "Escribí un mensaje.";
  if (t.length > MAX_FORO) return `El mensaje puede tener hasta ${MAX_FORO} caracteres.`;
  if (LINK.test(t) || DOMINIO.test(t)) return "No se pueden compartir enlaces.";
  if (CORREO.test(t)) return "No se pueden compartir correos.";
  if (TELEFONO.test(t)) return "No se pueden compartir teléfonos ni números largos.";
  return null;
}
export type MensajeForo = { id: string; autor: string; avatar: string; es_profe: boolean; texto: string; creado_en: string; mio: boolean; avisos: number };

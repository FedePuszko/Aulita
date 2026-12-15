// Textos y reglas de los anuncios y de la campanita de avisos.
export const MAX_TITULO = 80;
export const MAX_ANUNCIO = 300;

export function errorAnuncio(titulo: string, texto: string): string | null {
  const t = titulo.trim(), x = texto.trim();
  if (!t) return "Escribí un título.";
  if (t.length > MAX_TITULO) return `El título es muy largo (máximo ${MAX_TITULO} caracteres).`;
  if (!x) return "Escribí el texto del anuncio.";
  if (x.length > MAX_ANUNCIO) return `El texto es muy largo (máximo ${MAX_ANUNCIO} caracteres).`;
  return null;
}

export const TIPO_AVISO: Record<string, string> = {
  tarea_nueva: "🆕 Tarea nueva", tarea_corregida: "✅ Tarea corregida", tarea_modificada: "✏️ Tarea modificada",
  nota: "📊 Nota", comentario: "💬 Comentario", anuncio: "📢 Anuncio", logro: "🏅 Logro",
};
export const etiquetaAviso = (tipo: string) => (Object.hasOwn(TIPO_AVISO, tipo) ? TIPO_AVISO[tipo] : "🔔 Aviso");

// El contador de la campanita: nada si los avisos están silenciados; "9+" a partir de 10.
export function contadorAvisos(sinLeer: number, silenciado: boolean): string {
  if (silenciado || sinLeer <= 0) return "";
  return sinLeer > 9 ? "9+" : String(sinLeer);
}

// Fijados primero; dentro de cada grupo, los más nuevos arriba.
export function ordenarAnuncios<T extends { fijado: boolean; creado_en: string }>(a: T[]): T[] {
  return [...a].sort((x, y) => Number(y.fijado) - Number(x.fijado) || y.creado_en.localeCompare(x.creado_en));
}

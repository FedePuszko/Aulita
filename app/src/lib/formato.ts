// Formatos de texto compartidos por las pantallas.
export const MAX_COMENTARIO = 300;

// "2026-12-14T22:30:00Z" -> "14/12 19:30" (hora del dispositivo). Si no es una fecha, queda vacío.
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

// Las notas se muestran con coma ("8,5") y sin ceros de más ("8").
export function notaTexto(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return String(Math.round(Number(n) * 10) / 10).replace(".", ",");
}

export function errorComentario(texto: string): string {
  if (!texto.trim()) return "Escribí algo antes de enviar.";
  if (texto.trim().length > MAX_COMENTARIO) return `El comentario es muy largo (máximo ${MAX_COMENTARIO} caracteres).`;
  return "";
}

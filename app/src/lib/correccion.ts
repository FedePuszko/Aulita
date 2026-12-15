// Reglas de la corrección del docente. La base las vuelve a verificar (corregir_tarea): acá se avisa antes de enviar.
export const MAX_DEVOLUCION = 2000;
export const NIVELES = [1, 2, 3, 4] as const;
export const ETIQUETA_NIVEL: Record<number, string> = { 1: "1 · Inicial", 2: "2 · En proceso", 3: "3 · Logrado", 4: "4 · Destacado" };

export type CriterioPeso = { id: string; peso: number };
export type Niveles = Record<string, number>;

// Nota sugerida: promedio ponderado de los niveles (4 = 10), con un decimal y mínimo 1. Sin rúbrica o con criterios sin puntuar: no hay sugerencia.
export function notaSugerida(criterios: CriterioPeso[], niveles: Niveles): number | null {
  const total = criterios.reduce((a, c) => a + c.peso, 0);
  if (criterios.length === 0 || total <= 0 || criterios.some((c) => !niveles[c.id])) return null;
  const f = criterios.reduce((a, c) => a + c.peso * (niveles[c.id] / 4), 0) / total;
  return Math.max(1, Math.round(f * 100) / 10);
}

// "8", "8,5" y "8.5" valen; de 1 a 10 y con un decimal como máximo.
export function leerNota(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d)?$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 10 ? n : null;
}

export type Correccion = {
  resultado: "completa" | "a_corregir"; conNota: boolean; criterios: CriterioPeso[]; niveles: Niveles; notaTexto: string; devolucion: string;
};

export function errorCorreccion(c: Correccion): string {
  if (c.devolucion.length > MAX_DEVOLUCION) return `La devolución es demasiado larga (máximo ${MAX_DEVOLUCION} caracteres).`;
  if (c.resultado === "a_corregir") return c.devolucion.trim() ? "" : "Para pedir correcciones escribí una devolución.";
  if (c.criterios.some((x) => !c.niveles[x.id])) return "Puntuá todos los criterios de la rúbrica.";
  if (c.conNota && leerNota(c.notaTexto) === null) return "La nota va de 1 a 10, con un decimal como máximo.";
  return "";
}

export function argumentosCorreccion(entrega: string, c: Correccion) {
  return {
    p_entrega: entrega,
    p_resultado: c.resultado,
    p_nota: c.resultado === "completa" && c.conNota ? leerNota(c.notaTexto) : null,
    p_devolucion: c.devolucion.trim() || null,
    p_niveles: c.criterios.filter((x) => c.niveles[x.id]).map((x) => ({ criterio: x.id, nivel: c.niveles[x.id] })),
  };
}

// Cuestionarios: opción múltiple (una correcta, se corrige sola) y a desarrollar (las corrige el docente).
export const MAX_PREGUNTAS = 30;
export const MAX_ENUNCIADO = 300;
export const MAX_OPCION = 100;
export const MAX_RESPUESTA = 2000;

export type OpcionEd = { texto: string; correcta: boolean };
export type PreguntaEd = { tipo: "multiple" | "desarrollo"; enunciado: string; opciones: OpcionEd[] };
export type PreguntaVista = { pregunta: string; orden: number; tipo: "multiple" | "desarrollo"; enunciado: string; opciones: { id: string; texto: string; correcta?: boolean }[] };
export type Resultado = { estado: string; aciertos: number; total: number; nota: number | null };

export const preguntaNueva = (tipo: "multiple" | "desarrollo"): PreguntaEd =>
  ({ tipo, enunciado: "", opciones: tipo === "multiple" ? [{ texto: "", correcta: true }, { texto: "", correcta: false }] : [] });

// Mismas reglas que la base. Devuelve el primer problema o null.
export function errorPreguntas(ps: PreguntaEd[]): string | null {
  if (ps.length > MAX_PREGUNTAS) return `Hasta ${MAX_PREGUNTAS} preguntas.`;
  for (const [i, p] of ps.entries()) {
    const n = i + 1;
    if (!p.enunciado.trim()) return `La pregunta ${n} no tiene enunciado.`;
    if (p.enunciado.trim().length > MAX_ENUNCIADO) return `El enunciado de la pregunta ${n} pasa de ${MAX_ENUNCIADO} caracteres.`;
    if (p.tipo === "multiple") {
      if (p.opciones.length < 2 || p.opciones.length > 6) return `La pregunta ${n} necesita de 2 a 6 opciones.`;
      if (p.opciones.some((o) => !o.texto.trim() || o.texto.trim().length > MAX_OPCION)) return `Las opciones de la pregunta ${n} van de 1 a ${MAX_OPCION} caracteres.`;
      if (p.opciones.filter((o) => o.correcta).length !== 1) return `La pregunta ${n} tiene que tener exactamente una opción correcta.`;
    }
  }
  return null;
}
export const aJson = (ps: PreguntaEd[]) => ps.map((p) => p.tipo === "multiple"
  ? { tipo: p.tipo, enunciado: p.enunciado.trim(), opciones: p.opciones.map((o) => ({ texto: o.texto.trim(), correcta: o.correcta })) }
  : { tipo: p.tipo, enunciado: p.enunciado.trim() });

export type Respuestas = Record<string, { opcion?: string; texto?: string }>;
export function errorRespuestas(ps: PreguntaVista[], r: Respuestas): string | null {
  for (const p of ps) {
    const x = r[p.pregunta];
    if (p.tipo === "multiple" && !x?.opcion) return "Elegí una opción en cada pregunta.";
    if (p.tipo === "desarrollo" && !(x?.texto ?? "").trim()) return "Escribí tu respuesta en cada pregunta a desarrollar.";
    if (p.tipo === "desarrollo" && (x?.texto ?? "").trim().length > MAX_RESPUESTA) return `Cada respuesta puede tener hasta ${MAX_RESPUESTA} caracteres.`;
  }
  return null;
}
export const armarRespuestas = (ps: PreguntaVista[], r: Respuestas) =>
  ps.map((p) => (p.tipo === "multiple" ? { pregunta: p.pregunta, opcion: r[p.pregunta]?.opcion } : { pregunta: p.pregunta, texto: (r[p.pregunta]?.texto ?? "").trim() }));
export const textoResultado = (x: Resultado) =>
  x.estado === "completa"
    ? `Acertaste ${x.aciertos} de ${x.total}.${x.nota != null ? ` Tu nota: ${String(x.nota).replace(".", ",")}.` : ""}`
    : "Enviaste tus respuestas. Tu profe corrige las preguntas a desarrollar.";

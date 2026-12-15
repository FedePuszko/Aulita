// Calendario y asistencias: todo con fechas "AAAA-MM-DD" (sin horas, para que no cambien por la zona horaria).
export type Iso = string;
export const ESTADOS_ASISTENCIA = ["P", "A", "T", "J"] as const;
export type EstadoAsistencia = (typeof ESTADOS_ASISTENCIA)[number];
export const ETIQUETA_ASISTENCIA: Record<EstadoAsistencia, string> = { P: "Presente", A: "Ausente", T: "Tarde", J: "Justificada" };
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
export const MAX_DIAS_AVISO = 14;
export const MAX_MOTIVO = 80;

const dos = (n: number) => String(n).padStart(2, "0");
export const aIso = (d: Date): Iso => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
// Se arma a mediodía para que un cambio de hora no corra el día.
export const deIso = (f: Iso): Date => { const [a, m, d] = f.split("-").map(Number); return new Date(a, m - 1, d, 12); };
export const esIso = (f: string | null | undefined): f is Iso => {
  if (!f || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = deIso(f); return aIso(d) === f;
};
export const sumarDias = (f: Iso, n: number): Iso => { const d = deIso(f); d.setDate(d.getDate() + n); return aIso(d); };
// 0 = lunes … 6 = domingo
export const diaSemana = (f: Iso) => (deIso(f).getDay() + 6) % 7;
export const lunesDe = (f: Iso): Iso => sumarDias(f, -diaSemana(f));
export const semanaDe = (f: Iso): Iso[] => { const l = lunesDe(f); return Array.from({ length: 7 }, (_, i) => sumarDias(l, i)); };

// Semanas de un mes (lunes a domingo); los lugares fuera del mes quedan en null.
export function grillaMes(anio: number, mes: number): (Iso | null)[][] {
  const primero = aIso(new Date(anio, mes, 1, 12));
  const dias = new Date(anio, mes + 1, 0).getDate();
  const celdas: (Iso | null)[] = Array(diaSemana(primero)).fill(null);
  for (let i = 1; i <= dias; i++) celdas.push(aIso(new Date(anio, mes, i, 12)));
  while (celdas.length % 7) celdas.push(null);
  const semanas: (Iso | null)[][] = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));
  return semanas;
}

export function fechaLarga(f: Iso): string {
  if (!esIso(f)) return "";
  const d = deIso(f); return `${DIAS[diaSemana(f)]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}
export function fechaCorta(f: Iso): string { return esIso(f) ? `${f.slice(8)}/${f.slice(5, 7)}` : ""; }

// Bimestres del ciclo lectivo (supuesto a confirmar con la escuela): 1.º mar–abr, 2.º may–jun, 3.º jul–sep, 4.º oct–dic.
// Enero y febrero se cuentan con el 1.º.
const MESES_BIMESTRE: [number, number][] = [[0, 3], [4, 5], [6, 8], [9, 11]]; // mes inicial y final (0 = enero)
export function bimestreDe(f: Iso): 1 | 2 | 3 | 4 {
  const m = deIso(f).getMonth();
  const i = MESES_BIMESTRE.findIndex(([a, b]) => m >= a && m <= b);
  return (i + 1) as 1 | 2 | 3 | 4;
}
export function rangoBimestre(n: number, anio: number): { desde: Iso; hasta: Iso } {
  const [a, b] = MESES_BIMESTRE[Math.min(Math.max(n, 1), 4) - 1];
  return { desde: aIso(new Date(anio, a, 1, 12)), hasta: aIso(new Date(anio, b + 1, 0, 12)) };
}

// Asistencia: presente y tarde cuentan; la justificada no entra en la cuenta.
export type Marca = { estado: string };
export type ResumenAsistencia = { P: number; A: number; T: number; J: number; registros: number; porcentaje: number | null };
export function resumenAsistencia(marcas: Marca[]): ResumenAsistencia {
  const r: ResumenAsistencia = { P: 0, A: 0, T: 0, J: 0, registros: 0, porcentaje: null };
  for (const m of marcas) if (Object.hasOwn(ETIQUETA_ASISTENCIA, m.estado)) { r[m.estado as EstadoAsistencia]++; r.registros++; }
  const base = r.P + r.T + r.A;
  r.porcentaje = base === 0 ? null : Math.round((1000 * (r.P + r.T)) / base) / 10;
  return r;
}
export const porcentajeTexto = (p: number | null) => (p === null ? "—" : `${String(p).replace(".", ",")} %`);

// Un aviso va desde hoy hasta 14 días adelante.
export function errorAviso(fecha: string, hoy: Iso, tipo: string): string | null {
  if (!esIso(fecha)) return "Elegí un día.";
  if (fecha < hoy) return "Ese día ya pasó.";
  if (fecha > sumarDias(hoy, MAX_DIAS_AVISO)) return `Solo se puede avisar hasta ${MAX_DIAS_AVISO} días adelante.`;
  if (tipo !== "falta" && tipo !== "tarde") return "Elegí si faltás o llegás tarde.";
  return null;
}

// ───────── Eventos del calendario ─────────
export type TipoEvento = "tarea" | "sin_clase" | "asistencia" | "aviso";
export type Evento = { fecha: Iso; tipo: TipoEvento; titulo: string; detalle?: string; color?: string };
type Materia = { id: string; nombre: string; color: string };
export function armarEventos(d: {
  materias: Materia[];
  tareas: { titulo: string; fecha_limite: string | null; materia_id: string }[];
  sinClase: { fecha: string; motivo: string }[];
  asistencias: { materia_id: string; fecha: string; estado: string }[];
  avisos: { materia_id: string; fecha: string; tipo: string }[];
}): Evento[] {
  const mat = (id: string) => d.materias.find((m) => m.id === id);
  const e: Evento[] = [];
  for (const t of d.tareas) if (esIso(t.fecha_limite)) e.push({ fecha: t.fecha_limite, tipo: "tarea", titulo: `Entrega: ${t.titulo}`, detalle: mat(t.materia_id)?.nombre, color: mat(t.materia_id)?.color });
  for (const s of d.sinClase) if (esIso(s.fecha)) e.push({ fecha: s.fecha, tipo: "sin_clase", titulo: "Sin clases", detalle: s.motivo });
  for (const a of d.asistencias) if (esIso(a.fecha) && Object.hasOwn(ETIQUETA_ASISTENCIA, a.estado))
    e.push({ fecha: a.fecha, tipo: "asistencia", titulo: ETIQUETA_ASISTENCIA[a.estado as EstadoAsistencia], detalle: mat(a.materia_id)?.nombre, color: mat(a.materia_id)?.color });
  for (const a of d.avisos) if (esIso(a.fecha)) e.push({ fecha: a.fecha, tipo: "aviso", titulo: a.tipo === "tarde" ? "Avisaste que llegás tarde" : "Avisaste que faltás", detalle: mat(a.materia_id)?.nombre, color: mat(a.materia_id)?.color });
  const orden: Record<TipoEvento, number> = { sin_clase: 0, aviso: 1, asistencia: 2, tarea: 3 };
  return e.sort((x, y) => x.fecha.localeCompare(y.fecha) || orden[x.tipo] - orden[y.tipo] || x.titulo.localeCompare(y.titulo));
}
export const eventosDe = (e: Evento[], f: Iso) => e.filter((x) => x.fecha === f);
export const eventosEntre = (e: Evento[], desde: Iso, hasta: Iso) => e.filter((x) => x.fecha >= desde && x.fecha <= hasta);

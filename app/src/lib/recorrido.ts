// Recorrido de una materia (unidades con subtemas y fechas), autoevaluación y recursos. La base vuelve a verificar todo.
import { esIso, type Iso } from "./calendario";

export type Unidad = { id: string; materia_id?: string; orden: number; nombre: string; fecha_inicio: string | null; fecha_fin: string | null };
export type EstadoUnidad = "terminada" | "en_curso" | "proxima" | "sin_fecha";

export const MAX_NOMBRE_UNIDAD = 80;
export const MAX_NOMBRE_SUBTEMA = 100;
export const MAX_TITULO_RECURSO = 80;
export const MAX_DESC_RECURSO = 300;
export const MAX_URL = 300;

// "Terminada" = el docente ya cerró el dictado (hay fecha de fin y ya pasó): recién ahí se autoevalúa.
export function estadoUnidad(u: Pick<Unidad, "fecha_inicio" | "fecha_fin">, hoy: Iso): EstadoUnidad {
  if (esIso(u.fecha_fin) && u.fecha_fin <= hoy) return "terminada";
  if (esIso(u.fecha_inicio) && u.fecha_inicio > hoy) return "proxima";
  if (esIso(u.fecha_inicio)) return "en_curso";
  return "sin_fecha";
}
export const ETIQUETA_ESTADO: Record<EstadoUnidad, string> = { terminada: "Terminada", en_curso: "En curso", proxima: "Próxima", sin_fecha: "Sin fecha" };
export const puedeAutoevaluar = (u: Pick<Unidad, "fecha_inicio" | "fecha_fin">, hoy: Iso) => estadoUnidad(u, hoy) === "terminada";

// Por fecha de inicio (las que no tienen, al final) y luego por orden y nombre.
export function ordenarUnidades<T extends Unidad>(l: T[]): T[] {
  return [...l].sort((a, b) => (a.fecha_inicio ?? "9999").localeCompare(b.fecha_inicio ?? "9999") || a.orden - b.orden || a.nombre.localeCompare(b.nombre));
}
export function avance(unidades: Pick<Unidad, "fecha_inicio" | "fecha_fin">[], hoy: Iso): { terminadas: number; total: number; porcentaje: number } {
  const terminadas = unidades.filter((u) => estadoUnidad(u, hoy) === "terminada").length;
  return { terminadas, total: unidades.length, porcentaje: unidades.length ? Math.round((100 * terminadas) / unidades.length) : 0 };
}

export const NIVELES_AUTOEVAL = [
  { nivel: 1, texto: "No lo entendí" }, { nivel: 2, texto: "Entendí muy poco" }, { nivel: 3, texto: "Entendí lo básico" },
  { nivel: 4, texto: "Lo entendí bien" }, { nivel: 5, texto: "Lo domino" },
] as const;
export const textoNivel = (n: number) => NIVELES_AUTOEVAL.find((x) => x.nivel === n)?.texto ?? "";

export function errorUnidad(nombre: string, inicio: string, fin: string): string | null {
  const n = nombre.trim();
  if (!n) return "Escribí el nombre de la unidad.";
  if (n.length > MAX_NOMBRE_UNIDAD) return `El nombre es muy largo (máximo ${MAX_NOMBRE_UNIDAD} caracteres).`;
  if (inicio && !esIso(inicio)) return "La fecha de inicio no es válida.";
  if (fin && !esIso(fin)) return "La fecha de fin no es válida.";
  if (inicio && fin && fin < inicio) return "El fin no puede ser anterior al inicio.";
  return null;
}
export function errorSubtema(nombre: string): string | null {
  const n = nombre.trim();
  if (!n) return "Escribí el nombre del subtema.";
  return n.length > MAX_NOMBRE_SUBTEMA ? `El nombre es muy largo (máximo ${MAX_NOMBRE_SUBTEMA} caracteres).` : null;
}

// ───────── Recursos ─────────
export const CATEGORIAS = [
  { id: "material_docente", nombre: "Material del docente" }, { id: "recomendado", nombre: "Material recomendado" },
  { id: "herramienta", nombre: "Herramientas digitales" }, { id: "sitio", nombre: "Sitios web de referencia" }, { id: "otro", nombre: "Otros" },
] as const;
export type Categoria = (typeof CATEGORIAS)[number]["id"];
export const nombreCategoria = (id: string) => CATEGORIAS.find((c) => c.id === id)?.nombre ?? "Otros";
// Solo enlaces https sin espacios: nunca se arma un enlace con otra cosa (por ejemplo "javascript:").
export const esUrlSegura = (u: string | null | undefined): u is string => Boolean(u) && /^https:\/\/[^\s]+$/i.test(u as string) && (u as string).length <= MAX_URL;
export function errorRecurso(titulo: string, desc: string, url: string): string | null {
  const t = titulo.trim();
  if (!t) return "Escribí el título.";
  if (t.length > MAX_TITULO_RECURSO) return `El título es muy largo (máximo ${MAX_TITULO_RECURSO} caracteres).`;
  if (desc.trim().length > MAX_DESC_RECURSO) return `La descripción es muy larga (máximo ${MAX_DESC_RECURSO} caracteres).`;
  if (url.trim() && !esUrlSegura(url.trim())) return "El enlace tiene que empezar con https:// y no puede tener espacios.";
  return null;
}
export function agruparRecursos<T extends { categoria: string }>(l: T[]): { id: string; nombre: string; items: T[] }[] {
  return CATEGORIAS.map((c) => ({ id: c.id as string, nombre: c.nombre as string, items: l.filter((r) => r.categoria === c.id) })).filter((g) => g.items.length > 0);
}

// ───────── Vista del docente ─────────
export type Autoeval = { unidad_id: string; estudiante_id: string; nivel: number };
export type Repaso = { subtema_id: string; estudiante_id: string };
export type ResumenUnidad = { respondieron: number; promedio: number | null; porSubtema: { subtema_id: string; estudiantes: string[] }[] };
export function resumenAutoevaluacion(unidadId: string, subtemas: { id: string; unidad_id: string }[], autoevals: Autoeval[], repasos: Repaso[]): ResumenUnidad {
  const mias = autoevals.filter((a) => a.unidad_id === unidadId);
  const promedio = mias.length ? Math.round((10 * mias.reduce((s, a) => s + a.nivel, 0)) / mias.length) / 10 : null;
  const ids = subtemas.filter((s) => s.unidad_id === unidadId).map((s) => s.id);
  return { respondieron: mias.length, promedio, porSubtema: ids.map((id) => ({ subtema_id: id, estudiantes: repasos.filter((r) => r.subtema_id === id).map((r) => r.estudiante_id) })) };
}

// Progreso de un estudiante en las tareas publicadas (sin archivadas) de una materia.
export type TareaP = { id: string; estado: string; archivada?: boolean };
export type EntregaP = { tarea_id: string; estudiante_id: string; estado: string };
export function progresoTareas(tareas: TareaP[], entregas: EntregaP[], estudiante: string) {
  const activas = tareas.filter((t) => t.estado === "publicada" && !t.archivada);
  const mias = entregas.filter((e) => e.estudiante_id === estudiante && activas.some((t) => t.id === e.tarea_id));
  const cuenta = (s: string) => mias.filter((e) => e.estado === s).length;
  const completas = cuenta("completa");
  return { total: activas.length, completas, entregadas: cuenta("entregada"), aCorregir: cuenta("a_corregir"), pendientes: activas.length - mias.length, porcentaje: activas.length ? Math.round((100 * completas) / activas.length) : null };
}

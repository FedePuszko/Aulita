// Niveles, títulos, íconos y avatares. Son solo textos y emojis: no hay fotos de personas.
import { XP_POR_NIVEL, nivelDeXp } from "./entregas";
import { supabase } from "./supabase";

export const MAX_NIVEL_TITULO = 30;
export const TITULOS = [
  "Aprendiz", "Curioso", "Explorador", "Tornillo suelto", "Cablecito", "Soldador novato", "Prototipador", "Depurador", "Bit valiente", "Circuito vivo",
  "Programador", "Ingeniero junior", "Armador", "Domador de bugs", "Compilador humano", "Arquitecto", "Maker", "Optimizador", "Hacker amable", "Mentor",
  "Cerebro del taller", "Mago del código", "Maestro del circuito", "Líder de equipo", "Inventor", "Innovador", "Sabio digital", "Gran maestro", "Leyenda del taller", "Leyenda eterna",
];
export const tituloDeNivel = (n: number) => TITULOS[Math.min(Math.max(Math.floor(n), 1), MAX_NIVEL_TITULO) - 1];
// El color del símbolo cambia cada 3 niveles.
export const COLORES_NIVEL = ["#C9B8A8", "#8FD3B0", "#7FC4F2", "#B79CD9", "#F2A07F", "#F2C94C", "#E87D9A", "#5BB5A2", "#8B6FD6", "#2B2140"];
export const grupoDeNivel = (n: number) => Math.floor((Math.max(1, Math.floor(n)) - 1) / 3);
export const colorDeNivel = (n: number) => COLORES_NIVEL[grupoDeNivel(n) % COLORES_NIVEL.length];
export { XP_POR_NIVEL, nivelDeXp };

export const ICONOS: Record<string, string> = {
  estrella: "⭐", cohete: "🚀", fuego: "🔥", reloj: "⏰", libro: "📘", trofeo: "🏆", rayo: "⚡", corona: "👑", medalla: "🏅", llave: "🔑",
};
export const iconoLogro = (k: string | null | undefined) => (k && Object.hasOwn(ICONOS, k) ? ICONOS[k] : "⭐");
export const CLAVES_ICONO = Object.keys(ICONOS);
export const XP_LOGRO_DOCENTE = [0, 50, 100, 150, 200];

export const AVATARES = [
  { id: "a1", emoji: "🦊", fondo: "#FFD9C2" }, { id: "a2", emoji: "🐙", fondo: "#D8C8FF" }, { id: "a3", emoji: "🦉", fondo: "#BFE3FF" },
  { id: "a4", emoji: "🐢", fondo: "#BDEBD0" }, { id: "a5", emoji: "🦄", fondo: "#F9D1E6" }, { id: "a6", emoji: "🐧", fondo: "#D6E4F7" },
  { id: "a7", emoji: "🐼", fondo: "#EEEEEE" }, { id: "a8", emoji: "🦖", fondo: "#CDEFB8" }, { id: "a9", emoji: "🐝", fondo: "#FFF1A8" },
  { id: "a10", emoji: "🐬", fondo: "#B9ECF5" }, { id: "a11", emoji: "🦋", fondo: "#E3CCF7" }, { id: "a12", emoji: "🤖", fondo: "#FFC9B8" },
];
// Los avatares de docente llevan un birrete: es lo que los distingue.
export const AVATARES_DOCENTE = [
  { id: "d1", emoji: "🦉", fondo: "#D8C8FF" }, { id: "d2", emoji: "🦊", fondo: "#FFD9C2" }, { id: "d3", emoji: "🐙", fondo: "#BFE3FF" },
  { id: "d4", emoji: "🐢", fondo: "#BDEBD0" }, { id: "d5", emoji: "🦄", fondo: "#F9D1E6" }, { id: "d6", emoji: "🤖", fondo: "#FFC9B8" },
];
export const avatarDe = (id: string | null | undefined) => [...AVATARES, ...AVATARES_DOCENTE].find((a) => a.id === id) ?? AVATARES[0];
export const esAvatarDocente = (id: string) => /^d[1-6]$/.test(id);

export const CATEGORIAS_RANKING = [
  { id: "asistencia", nombre: "Asistencia", ayuda: "Porcentaje de clases a las que asististe (mínimo 5 registros)." },
  { id: "logros", nombre: "Logros", ayuda: "Cantidad de logros desbloqueados." },
  { id: "racha", nombre: "Racha", ayuda: "Racha más larga de días de clase seguidos." },
] as const;
export const textoValor = (cat: string, v: number) => (cat === "asistencia" ? `${String(v).replace(".", ",")} %` : cat === "racha" ? `${v} días` : `${v}`);

export const PASOS_TUTORIAL = [
  { titulo: "¡Bienvenido a Aulita!", texto: "Acá ves tus tareas, notas, asistencias y todo lo de tu curso. Tu profe solo te conoce por tu apodo: no se usan fotos ni nombres." },
  { titulo: "Tareas y XP", texto: "Cada tarea completa te da XP. Cada 500 XP subís un nivel y cambia tu título. El XP lo define tu profe en cada tarea." },
  { titulo: "Logros", texto: "Los logros bloqueados están en gris con un candado. Al desbloquear uno aparece un aviso unos segundos, suma XP y queda en tu campanita." },
  { titulo: "Racha", texto: "Entrá a la app los días de clase para armar tu racha. Los fines de semana, feriados y días sin clase no la cortan." },
  { titulo: "Ranking", texto: "Podés ver el top 10 de tu curso. Si no querés aparecer, desactivalo en tu Perfil: solo vos vas a ver tu posición." },
  { titulo: "Cuidá tu privacidad", texto: "No compartas tu PIN, tus datos ni los de tus compañeros, ni en tareas ni en el foro. Podés repetir este tutorial desde tu Perfil." },
];

export type Progreso = { xp_total: number; nivel: number; racha_actual: number; racha_maxima: number; logros: number; avatar: string; ranking_visible: boolean; tutorial_visto: boolean };
export type LogroNuevo = { id: string; nombre: string; descripcion: string; icono: string; xp: number };
export type LogroVista = { id: string; ganado: boolean; nombre: string | null; descripcion: string | null; icono: string | null; xp: number | null; obtenido_en: string | null; visto: boolean | null };
export type FilaRanking = { posicion: number; apodo: string; avatar: string; valor: number; soy_yo: boolean };

// Llama a la base sin lanzar nunca: una falla de red no debe romper la pantalla.
export async function rpcSeguro<T = unknown>(nombre: string, args?: Record<string, unknown>): Promise<{ data: T | null; error: boolean }> {
  try {
    const r = await supabase!.rpc(nombre, args);
    return r.error ? { data: null, error: true } : { data: (r.data ?? null) as T | null, error: false };
  } catch { return { data: null, error: true }; }
}

export const logrosSinVer = (l: LogroVista[]) => l.filter((x) => x.ganado && !x.visto).length;
export const resumenLogros = (l: LogroVista[]) => ({ ganados: l.filter((x) => x.ganado).length, total: l.length });

// Lo que devuelve la base viene como lista de una fila: se valida la forma antes de usarlo.
export function primerProgreso(d: unknown): Progreso | null {
  const f = Array.isArray(d) ? d[0] : d;
  return f && typeof f === "object" && typeof (f as Progreso).xp_total === "number" ? (f as Progreso) : null;
}

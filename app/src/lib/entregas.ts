// Reglas de la entrega de tareas del lado del estudiante. La base las vuelve a verificar: acá se avisa antes de subir nada.
export const EXTENSIONES = ["pdf", "ino", "c", "cpp", "h", "java", "py", "js", "zip"] as const;
export const MAX_ARCHIVOS = 3;
export const MAX_BYTES = 10 * 1024 * 1024;
export const XP_POR_NIVEL = 500;

const EXT = new RegExp(`\\.(${EXTENSIONES.join("|")})$`, "i");

export type ArchivoElegido = { name: string; size: number };

export function validarArchivos(archivos: ArchivoElegido[]): string {
  if (archivos.length === 0) return "Elegí al menos un archivo.";
  if (archivos.length > MAX_ARCHIVOS) return `Se pueden entregar hasta ${MAX_ARCHIVOS} archivos.`;
  for (const f of archivos) {
    if (!EXT.test(f.name)) return `"${f.name}": ese tipo de archivo no se acepta. Se aceptan ${EXTENSIONES.map((e) => "." + e).join(", ")}.`;
    if (f.size === 0) return `"${f.name}" está vacío.`;
    if (f.size > MAX_BYTES) return `"${f.name}" pesa más de 10 MB.`;
  }
  const nombres = archivos.map((f) => f.name.toLowerCase());
  if (new Set(nombres).size !== nombres.length) return "Hay dos archivos con el mismo nombre.";
  return "";
}

// Nombre apto para la ruta del bucket: sin tildes, espacios ni símbolos, y siempre con su extensión.
export function nombreSeguro(nombre: string): string {
  const m = EXT.exec(nombre);
  const ext = m ? m[0].toLowerCase() : "";
  const sinExt = m ? nombre.slice(0, nombre.length - m[0].length) : nombre;
  const base = sinExt.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50);
  return (base || "archivo") + ext;
}

export const tamano = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);

export function nivelDeXp(xp: number) {
  const x = Math.max(0, Math.floor(xp));
  return { nivel: Math.floor(x / XP_POR_NIVEL) + 1, enNivel: x % XP_POR_NIVEL };
}

export type EstadoTarea = "pendiente" | "entregada" | "a_corregir" | "completa";
export const ETIQUETA: Record<EstadoTarea, string> = { pendiente: "pendiente", entregada: "entregada", a_corregir: "a corregir", completa: "completa" };
export const estadoDe = (entrega: { estado: string } | null | undefined): EstadoTarea =>
  entrega && (entrega.estado === "entregada" || entrega.estado === "a_corregir" || entrega.estado === "completa") ? entrega.estado : "pendiente";

export const fechaCorta = (f: string | null) => (f ? f.split("-").reverse().slice(0, 2).join("/") : "sin fecha");
export const hoyLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const vencida = (fecha: string | null, estado: EstadoTarea, hoy = hoyLocal()) =>
  Boolean(fecha) && (estado === "pendiente" || estado === "a_corregir") && (fecha as string) < hoy;

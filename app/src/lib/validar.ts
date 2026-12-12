// Mismas reglas que el servidor (una sola fuente), con mensajes para mostrar en pantalla.
export { esApodo, esCodigo, esPinValido } from "../../../supabase/functions/ingreso/logica.ts";
import { esApodo, esCodigo, esPinValido } from "../../../supabase/functions/ingreso/logica.ts";

export const errorCodigo = (v: string) => (esCodigo(v.trim()) ? "" : "Revisá el código del curso");
export const errorApodo = (v: string) => (esApodo(v.trim()) ? "" : "De 3 a 20 letras, números, _ o -");
export const errorPin = (v: string) => (esPinValido(v) ? "" : "4 números, y que no sea algo obvio (0000, 1234…)");

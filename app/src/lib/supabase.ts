import { createClient } from "@supabase/supabase-js";

export const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL as string | undefined;
export const CLAVE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configurado = Boolean(URL_SUPABASE && CLAVE_ANON);

// La sesión queda solo en esta pestaña (sessionStorage): en una compu compartida de la escuela no queda abierta al cerrar.
export const supabase = configurado
  ? createClient(URL_SUPABASE!, CLAVE_ANON!, { auth: { storage: window.sessionStorage, autoRefreshToken: true, persistSession: true } })
  : null;

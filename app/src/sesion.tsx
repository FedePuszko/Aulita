import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./lib/supabase";
import type { Sesion } from "./lib/ingreso";

export type Estado =
  | { tipo: "cargando" }
  | { tipo: "afuera" }
  | { tipo: "docente_2fa" }                                   // entró con clave pero falta el segundo factor
  | { tipo: "docente" }
  | { tipo: "estudiante"; apodo: string; aprobado: boolean; baja: boolean; debePin: boolean }
  | { tipo: "sin_rol" };

interface Ctx { estado: Estado; recargar(): Promise<void>; tomarSesion(s: Sesion, debePin: boolean): Promise<void>; salir(): Promise<void> }
const Contexto = createContext<Ctx | null>(null);
export const useSesion = () => useContext(Contexto)!;

const CLAVE_PIN = "aulita-debe-pin"; // sobrevive a recargar la pestaña, no a cerrarla

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });

  const recargar = useCallback(async () => {
    if (!supabase) return setEstado({ tipo: "afuera" });
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return setEstado({ tipo: "afuera" });
    const uid = session.user.id;
    const est = await supabase.from("estudiantes").select("apodo,estado").eq("id", uid).maybeSingle();
    if (est.data) {
      return setEstado({
        tipo: "estudiante", apodo: est.data.apodo, aprobado: est.data.estado === "aprobado", baja: est.data.estado === "baja",
        debePin: sessionStorage.getItem(CLAVE_PIN) === "1",
      });
    }
    const pro = await supabase.from("profes").select("id").eq("id", uid).maybeSingle();
    if (pro.data) {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return setEstado({ tipo: aal?.currentLevel === "aal2" ? "docente" : "docente_2fa" });
    }
    setEstado({ tipo: "sin_rol" });
  }, []);

  useEffect(() => { void recargar(); }, [recargar]);

  const tomarSesion = useCallback(async (s: Sesion, debePin: boolean) => {
    if (!supabase) return;
    if (debePin) sessionStorage.setItem(CLAVE_PIN, "1"); else sessionStorage.removeItem(CLAVE_PIN);
    await supabase.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
    await recargar();
  }, [recargar]);

  const salir = useCallback(async () => {
    sessionStorage.removeItem(CLAVE_PIN);
    await supabase?.auth.signOut();
    setEstado({ tipo: "afuera" });
  }, []);

  return <Contexto.Provider value={{ estado, recargar, tomarSesion, salir }}>{children}</Contexto.Provider>;
}

import { useEffect, useState } from "react";
import { XP_POR_NIVEL, nivelDeXp } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { useSesion } from "../sesion";
import { Marco } from "./Marco";
import { Tareas } from "./Tareas";

export function Inicio() {
  const { estado, salir } = useSesion();
  const apodo = estado.tipo === "estudiante" ? estado.apodo : "";
  const [xp, setXp] = useState(0);
  const [vista, setVista] = useState<"inicio" | "tareas">("inicio");

  useEffect(() => {
    if (vista !== "inicio") return;
    void supabase!.from("tarea_entregas").select("xp_otorgado").then((r) => {
      if (!r.error) setXp(((r.data ?? []) as { xp_otorgado: number }[]).reduce((a, x) => a + (x.xp_otorgado || 0), 0));
    });
  }, [vista]);

  if (vista === "tareas") return <Tareas onVolver={() => setVista("inicio")} />;
  const { nivel, enNivel } = nivelDeXp(xp);
  return (
    <Marco titulo={`¡Hola, ${apodo}!`}>
      <div className="nivel">
        <span>Nivel {nivel}</span>
        <div className="barra"><i style={{ width: `${(enNivel / XP_POR_NIVEL) * 100}%` }} /></div>
        <small>{enNivel} / {XP_POR_NIVEL} XP</small>
      </div>
      <button className="btn" onClick={() => setVista("tareas")}>Mis tareas</button>
      <button className="btn sec" onClick={salir}>Salir</button>
    </Marco>
  );
}

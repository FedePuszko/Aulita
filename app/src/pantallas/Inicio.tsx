import { useEffect, useState } from "react";
import { contadorAvisos } from "../lib/avisos";
import { XP_POR_NIVEL, nivelDeXp } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { useSesion } from "../sesion";
import { Anuncios } from "./Anuncios";
import { Asistencia } from "./Asistencia";
import { Avisos } from "./Avisos";
import { Calendario } from "./Calendario";
import { Marco } from "./Marco";
import { Notas } from "./Notas";
import { Recorrido } from "./Recorrido";
import { Recursos } from "./Recursos";
import { Tareas } from "./Tareas";

type Vista = "inicio" | "tareas" | "notas" | "anuncios" | "avisos" | "calendario" | "asistencia" | "recorrido" | "recursos";

export function Inicio() {
  const { estado, salir } = useSesion();
  const apodo = estado.tipo === "estudiante" ? estado.apodo : "";
  const [xp, setXp] = useState(0);
  const [vista, setVista] = useState<Vista>("inicio");
  const [sinLeer, setSinLeer] = useState(0);
  const [silenciado, setSilenciado] = useState(false);

  useEffect(() => {
    if (vista !== "inicio") return;
    void supabase!.from("tarea_entregas").select("xp_otorgado").then((r) => {
      if (!r.error) setXp(((r.data ?? []) as { xp_otorgado: number }[]).reduce((a, x) => a + (x.xp_otorgado || 0), 0));
    });
    void supabase!.from("notificaciones").select("id").eq("leida", false).then((r) => {
      if (!r.error) setSinLeer((r.data ?? []).length);
    });
    void supabase!.from("estudiantes").select("avisos_silenciados").maybeSingle().then((r) => {
      if (!r.error && r.data) setSilenciado(Boolean((r.data as { avisos_silenciados: boolean }).avisos_silenciados));
    });
  }, [vista]);

  const volver = () => setVista("inicio");
  if (vista === "avisos") return <Avisos silenciado={silenciado} onCambio={setSilenciado} onVolver={volver} />;
  if (vista === "recorrido") return <Recorrido onVolver={volver} />;
  if (vista === "recursos") return <Recursos onVolver={volver} />;
  if (vista === "calendario") return <Calendario onVolver={volver} />;
  if (vista === "asistencia") return <Asistencia onVolver={volver} />;
  if (vista === "anuncios") return <Anuncios onVolver={volver} />;
  if (vista === "notas") return <Notas onVolver={volver} />;
  if (vista === "tareas") return <Tareas onVolver={volver} />;
  const { nivel, enNivel } = nivelDeXp(xp);
  const contador = contadorAvisos(sinLeer, silenciado);
  return (
    <Marco titulo={`¡Hola, ${apodo}!`}>
      <div className="nivel">
        <span>Nivel {nivel}</span>
        <div className="barra"><i style={{ width: `${(enNivel / XP_POR_NIVEL) * 100}%` }} /></div>
        <small>{enNivel} / {XP_POR_NIVEL} XP</small>
      </div>
      <button className="btn" onClick={() => setVista("tareas")}>Mis tareas</button>
      <button className="btn" onClick={() => setVista("notas")}>Mis notas</button>
      <button className="btn" onClick={() => setVista("recorrido")}>Recorrido</button>
      <button className="btn" onClick={() => setVista("recursos")}>Recursos</button>
      <button className="btn" onClick={() => setVista("calendario")}>Calendario</button>
      <button className="btn" onClick={() => setVista("asistencia")}>Asistencia</button>
      <button className="btn" onClick={() => setVista("anuncios")}>Anuncios</button>
      <button className="btn" onClick={() => setVista("avisos")} aria-label={contador ? `Avisos, ${contador} sin leer` : "Avisos"}>
        🔔 Avisos{contador ? <span className="contador"> ({contador})</span> : null}
      </button>
      <button className="btn sec" onClick={salir}>Salir</button>
    </Marco>
  );
}

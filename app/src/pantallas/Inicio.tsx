import { useEffect, useState } from "react";
import { contadorAvisos } from "../lib/avisos";
import { XP_POR_NIVEL, nivelDeXp } from "../lib/entregas";
import { colorDeNivel, iconoLogro, logrosSinVer, primerProgreso, rpcSeguro, tituloDeNivel, type LogroNuevo, type LogroVista, type Progreso } from "../lib/gamificacion";
import { supabase } from "../lib/supabase";
import { useSesion } from "../sesion";
import { Anuncios } from "./Anuncios";
import { Asistencia } from "./Asistencia";
import { Avisos } from "./Avisos";
import { Avatar } from "./Avatar";
import { Calendario } from "./Calendario";
import { Logros } from "./Logros";
import { Perfil } from "./Perfil";
import { Ranking } from "./Ranking";
import { Tutorial } from "./Tutorial";
import { Marco } from "./Marco";
import { Notas } from "./Notas";
import { Recorrido } from "./Recorrido";
import { Recursos } from "./Recursos";
import { Tareas } from "./Tareas";

type Vista = "inicio" | "tareas" | "notas" | "anuncios" | "avisos" | "calendario" | "asistencia" | "recorrido" | "recursos" | "logros" | "ranking" | "perfil";

export function Inicio() {
  const { estado, salir } = useSesion();
  const apodo = estado.tipo === "estudiante" ? estado.apodo : "";
  const [xp, setXp] = useState(0);
  const [vista, setVista] = useState<Vista>("inicio");
  const [sinLeer, setSinLeer] = useState(0);
  const [silenciado, setSilenciado] = useState(false);
  const [prog, setProg] = useState<Progreso | null>(null);
  const [nuevos, setNuevos] = useState<LogroNuevo[]>([]);
  const [sinVer, setSinVer] = useState(0);
  const [tutorial, setTutorial] = useState(false);
  const [tutoYa, setTutoYa] = useState(false);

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
    void (async () => {
      // Al abrir la app: se anota el día (racha) y se revisan los logros ganados desde la última vez.
      const rev = await rpcSeguro<LogroNuevo[]>("revisar_logros");
      if (Array.isArray(rev.data) && rev.data.length) setNuevos((x) => [...x, ...(rev.data as LogroNuevo[])]);
      const pr = await rpcSeguro<Progreso[] | Progreso>("mi_progreso");
      const fila = primerProgreso(pr.data);
      if (fila) { setProg(fila); setXp(fila.xp_total); if (!fila.tutorial_visto && !tutoYa) setTutorial(true); }
      const lg = await rpcSeguro<LogroVista[]>("mis_logros");
      if (Array.isArray(lg.data)) setSinVer(logrosSinVer(lg.data));
    })();
  }, [vista]); // eslint-disable-line react-hooks/exhaustive-deps

  // El aviso de logro desbloqueado se va solo a los 3 segundos.
  useEffect(() => {
    if (!nuevos.length) return;
    const h = setTimeout(() => setNuevos((x) => x.slice(1)), 3000);
    return () => clearTimeout(h);
  }, [nuevos]);

  async function terminarTutorial() {
    setTutorial(false); setTutoYa(true);
    await rpcSeguro("tutorial_terminado");
  }

  const volver = () => setVista("inicio");
  if (vista === "avisos") return <Avisos silenciado={silenciado} onCambio={setSilenciado} onVolver={volver} />;
  if (vista === "logros") return <Logros onVolver={volver} />;
  if (vista === "ranking") return <Ranking onVolver={volver} />;
  if (vista === "perfil") return <><Perfil apodo={apodo} onVolver={volver} onTutorial={() => setTutorial(true)} />{tutorial ? <Tutorial onTerminar={terminarTutorial} /> : null}</>;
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
      {nuevos.length ? (
        <button className="popup-logro" role="status" aria-live="polite" onClick={() => { setNuevos([]); setVista("logros"); }}>
          <span aria-hidden>{iconoLogro(nuevos[0].icono)}</span> <b>¡Logro desbloqueado!</b> {nuevos[0].nombre} · +{nuevos[0].xp} XP
        </button>
      ) : null}
      {tutorial ? <Tutorial onTerminar={terminarTutorial} /> : null}
      <div className="nivel">
        {prog ? <Avatar id={prog.avatar} tam={36} /> : null}
        <span><span style={{ color: colorDeNivel(nivel) }} aria-hidden>◆ </span>Nivel {nivel}{prog ? ` · ${tituloDeNivel(nivel)}` : ""}</span>
        <div className="barra"><i style={{ width: `${(enNivel / XP_POR_NIVEL) * 100}%` }} /></div>
        <small>{enNivel} / {XP_POR_NIVEL} XP</small>
      </div>
      {prog ? <small className="suave">🔥 Racha: {prog.racha_actual} días</small> : null}
      <button className="btn" onClick={() => setVista("tareas")}>Mis tareas</button>
      <button className="btn" onClick={() => setVista("logros")} aria-label={sinVer ? `Logros, ${sinVer} nuevos` : "Logros"}>🏆 Logros{sinVer ? <span className="contador"> ●</span> : null}</button>
      <button className="btn" onClick={() => setVista("ranking")}>Ranking</button>
      <button className="btn" onClick={() => setVista("perfil")}>Mi perfil</button>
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

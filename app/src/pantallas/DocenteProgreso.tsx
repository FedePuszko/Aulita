import { useEffect, useState } from "react";
import { notaTexto } from "../lib/formato";
import { nivelDeXp, tituloDeNivel } from "../lib/gamificacion";
import { notaFinal } from "../lib/notas";
import { progresoTareas, type Autoeval, type EntregaP, type TareaP } from "../lib/recorrido";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

type Alumno = { id: string; apodo: string; estado: string };
type Gan = { estudiante_id: string; xp_otorgado: number };

// Progreso general de cada estudiante en una materia: tareas, autoevaluaciones y nota final.
export function DocenteProgreso({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [tareas, setTareas] = useState<TareaP[]>([]);
  const [entregas, setEntregas] = useState<(EntregaP & { xp_otorgado?: number })[]>([]);
  const [autos, setAutos] = useState<Autoeval[]>([]);
  const [unidades, setUnidades] = useState<{ id: string }[]>([]);
  const [notas, setNotas] = useState<{ estudiante_id: string; nota: string | number }[]>([]);
  const [ganados, setGanados] = useState<Gan[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    void (async () => {
      const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
      const curso = (m.data as { curso_id: string } | null)?.curso_id;
      if (m.error || !curso) { setCargando(false); return setError(true); }
      const [a, t, e, au, u, n, lg] = await Promise.all([
        supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", curso).order("apodo"),
        supabase!.from("tareas").select("id,estado,archivada").eq("materia_id", materia.id),
        supabase!.from("tarea_entregas").select("tarea_id,estudiante_id,estado,xp_otorgado"),
        supabase!.from("autoevaluaciones").select("unidad_id,estudiante_id,nivel"),
        supabase!.from("unidades").select("id").eq("materia_id", materia.id),
        supabase!.from("notas_bimestre").select("estudiante_id,nota").eq("materia_id", materia.id),
        supabase!.from("logros_ganados").select("estudiante_id,xp_otorgado"),
      ]);
      setCargando(false);
      if (a.error || t.error || e.error || au.error || u.error || n.error) return setError(true);
      setGanados(lg.error ? [] : ((lg.data ?? []) as Gan[]));
      setAlumnos(((a.data ?? []) as Alumno[]).filter((x) => x.estado === "aprobado"));
      setTareas((t.data ?? []) as TareaP[]); setEntregas((e.data ?? []) as (EntregaP & { xp_otorgado?: number })[]); setAutos((au.data ?? []) as Autoeval[]);
      setUnidades((u.data ?? []) as { id: string }[]); setNotas((n.data ?? []) as { estudiante_id: string; nota: string | number }[]);
    })();
  }, [materia.id]);

  return (
    <Marco titulo={`Progreso · ${materia.nombre}`}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {error ? <Aviso tipo="error">No se pudo cargar el progreso. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : alumnos.length === 0 ? <p className="suave">Todavía no hay estudiantes aprobados en este curso.</p> : alumnos.map((a) => {
        const p = progresoTareas(tareas, entregas, a.id);
        const mias = autos.filter((x) => x.estudiante_id === a.id && unidades.some((u) => u.id === x.unidad_id));
        const final = notaFinal(notas.filter((n) => n.estudiante_id === a.id).map((n) => Number(n.nota)));
        const xpA = entregas.filter((x) => x.estudiante_id === a.id).reduce((s, x) => s + (x.xp_otorgado ?? 0), 0) + ganados.filter((g) => g.estudiante_id === a.id).reduce((s, g) => s + g.xp_otorgado, 0);
        const { nivel } = nivelDeXp(xpA);
        return (
          <div className="curso" key={a.id} aria-label={`Progreso de ${a.apodo}`}>
            <div className="fila"><b>{a.apodo}</b><span>Nota final: <b>{notaTexto(final)}</b></span></div>
            <div className="barra"><i style={{ width: `${p.porcentaje ?? 0}%` }} /></div>
            <p>Tareas completas: <b>{p.completas} de {p.total}</b>{p.porcentaje !== null ? ` (${p.porcentaje} %)` : ""}</p>
            <small className="suave">Por corregir {p.entregadas} · A corregir por el estudiante {p.aCorregir} · Sin entregar {p.pendientes}</small>
            <p aria-label={`Nivel de ${a.apodo}`}>Nivel <b>{nivel}</b> · {tituloDeNivel(nivel)} · {xpA} XP · logros: <b>{ganados.filter((g) => g.estudiante_id === a.id).length}</b></p>
            <p>Autoevaluaciones: <b>{mias.length} de {unidades.length}</b> unidades{mias.length ? ` · promedio ${String(Math.round((10 * mias.reduce((s, x) => s + x.nivel, 0)) / mias.length) / 10).replace(".", ",")}` : ""}</p>
          </div>
        );
      })}
    </Marco>
  );
}

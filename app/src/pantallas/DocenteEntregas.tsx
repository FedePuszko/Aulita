import { useCallback, useEffect, useState } from "react";
import { ETIQUETA, estadoDe, type EstadoTarea } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";
import { CorregirEntrega } from "./CorregirEntrega";
import type { MateriaAbierta } from "./DocenteTareas";

export type TareaCorregible = { id: string; titulo: string; con_nota: boolean; xp: number };
type Alumno = { id: string; apodo: string; estado: string };
type Entrega = { id: string; estudiante_id: string; estado: string; envio: number; nota: number | null };
const ORDEN: Record<EstadoTarea, number> = { entregada: 0, a_corregir: 1, pendiente: 2, completa: 3 };

export function DocenteEntregas({ tarea, materia, onVolver }: { tarea: TareaCorregible; materia: MateriaAbierta; onVolver(): void }) {
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [abierta, setAbierta] = useState<{ id: string; apodo: string } | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
    const curso = (m.data as { curso_id: string } | null)?.curso_id;
    if (m.error || !curso) { setCargando(false); return setMsg({ t: "error", x: "No se pudieron cargar las entregas." }); }
    const [a, e] = await Promise.all([
      supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", curso).order("apodo"),
      supabase!.from("tarea_entregas").select("id,estudiante_id,estado,envio,nota").eq("tarea_id", tarea.id),
    ]);
    setCargando(false);
    if (a.error || e.error) return setMsg({ t: "error", x: "No se pudieron cargar las entregas." });
    setAlumnos(((a.data ?? []) as Alumno[]).filter((x) => x.estado === "aprobado")); setEntregas((e.data ?? []) as Entrega[]);
  }, [materia.id, tarea.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  if (abierta) {
    return <CorregirEntrega tarea={tarea} entregaId={abierta.id} apodo={abierta.apodo}
      onVolver={(ok) => { setAbierta(null); if (ok) setMsg({ t: "ok", x: ok }); void cargar(); }} />;
  }

  const filas = alumnos.map((a) => { const e = entregas.find((x) => x.estudiante_id === a.id); return { a, e, est: estadoDe(e) }; })
    .sort((x, y) => ORDEN[x.est] - ORDEN[y.est] || x.a.apodo.localeCompare(y.a.apodo));
  const cuenta = (s: EstadoTarea) => filas.filter((f) => f.est === s).length;

  return (
    <Marco titulo={tarea.titulo}>
      <p className="suave">{materia.nombre} · {materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <h2>Entregas</h2>
      {cargando ? <p className="suave">Cargando…</p> : alumnos.length === 0 ? <p className="suave">Todavía no hay estudiantes aprobados en este curso.</p> : (
        <>
          <p className="suave" role="status">{cuenta("entregada")} por corregir · {cuenta("a_corregir")} con correcciones pedidas · {cuenta("pendiente")} sin entregar · {cuenta("completa")} completas</p>
          {filas.map(({ a, e, est }) => (
            <div className="fila" key={a.id}>
              <span>
                <b>{a.apodo}</b> <em className={`chip ${est}`}>{ETIQUETA[est]}</em>
                {e && e.envio > 1 ? <small className="suave"> · envío {e.envio}</small> : null}
                {est === "completa" && e?.nota != null ? <small className="suave"> · nota {e.nota}</small> : null}
              </span>
              {e ? (
                <button className={`btn chico${est === "entregada" ? "" : " sec"}`} onClick={() => setAbierta({ id: e.id, apodo: a.apodo })} aria-label={`${est === "entregada" ? "Corregir" : "Ver"} la entrega de ${a.apodo}`}>
                  {est === "entregada" ? "Corregir" : "Ver"}
                </button>
              ) : null}
            </div>
          ))}
        </>
      )}
    </Marco>
  );
}

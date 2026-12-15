import { useCallback, useEffect, useState } from "react";
import { aJson, errorPreguntas, MAX_ENUNCIADO, MAX_OPCION, MAX_PREGUNTAS, preguntaNueva, type PreguntaEd, type PreguntaVista } from "../lib/cuestionario";
import { rpcSeguro } from "../lib/gamificacion";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

// Armado del cuestionario de una tarea. Con entregas ya hechas no se puede cambiar.
export function DocenteCuestionario({ tarea, materia, onVolver }: { tarea: { id: string; titulo: string }; materia: MateriaAbierta; onVolver(): void }) {
  const [ps, setPs] = useState<PreguntaEd[]>([]);
  const [bloqueado, setBloqueado] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const [c, en] = await Promise.all([rpcSeguro<PreguntaVista[]>("cuestionario_editar", { p_tarea: tarea.id }), supabase!.from("tarea_entregas").select("id").eq("tarea_id", tarea.id).limit(1)]);
    if (c.error || en.error) return setMsg({ t: "error", x: "No se pudo cargar el cuestionario." });
    setBloqueado((en.data ?? []).length > 0);
    setPs((Array.isArray(c.data) ? c.data : []).map((p) => ({ tipo: p.tipo, enunciado: p.enunciado, opciones: p.opciones.map((o) => ({ texto: o.texto, correcta: Boolean(o.correcta) })) })));
  }, [tarea.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const cambiar = (i: number, p: PreguntaEd) => setPs(ps.map((x, j) => (j === i ? p : x)));
  async function guardar() {
    setMsg(null);
    const err = errorPreguntas(ps);
    if (err) return setMsg({ t: "error", x: err });
    setOcupado(true);
    const r = await rpcSeguro("cuestionario_guardar", { p_tarea: tarea.id, p_preguntas: aJson(ps) });
    setOcupado(false);
    setMsg(r.error ? { t: "error", x: "No se pudo guardar el cuestionario (si la tarea ya tiene entregas, no se puede cambiar)." } : { t: "ok", x: ps.length ? "Cuestionario guardado." : "Cuestionario vaciado: la tarea vuelve a entregarse con archivos." });
  }

  return (
    <Marco titulo={`Cuestionario · ${tarea.titulo}`}>
      <p className="suave">{materia.nombre} · {materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      {bloqueado ? <Aviso tipo="info">Esta tarea ya tiene entregas: el cuestionario no se puede cambiar.</Aviso> : null}
      <p className="suave">Opción múltiple (una correcta, se corrige sola) o a desarrollar (la corregís vos). Si todas son de opción múltiple, la nota es 10 × aciertos ÷ preguntas y el XP se da al enviar. Si no hay preguntas, la tarea se entrega con archivos.</p>
      {ps.map((p, i) => (
        <article className="curso" key={i} aria-label={`Pregunta ${i + 1}`}>
          <div className="fila"><b>{i + 1}. {p.tipo === "multiple" ? "Opción múltiple" : "A desarrollar"}</b>
            <button className="btn chico sec" disabled={bloqueado} onClick={() => setPs(ps.filter((_, j) => j !== i))} aria-label={`Quitar la pregunta ${i + 1}`}>Quitar</button></div>
          <textarea className="entrada" rows={2} disabled={bloqueado} maxLength={MAX_ENUNCIADO + 20} value={p.enunciado} placeholder="Enunciado" aria-label={`Enunciado de la pregunta ${i + 1}`} onChange={(e) => cambiar(i, { ...p, enunciado: e.target.value })} />
          {p.tipo === "multiple" ? (
            <>
              {p.opciones.map((o, k) => (
                <div className="fila" key={k}>
                  <input type="radio" disabled={bloqueado} checked={o.correcta} aria-label={`Opción ${k + 1} correcta de la pregunta ${i + 1}`} onChange={() => cambiar(i, { ...p, opciones: p.opciones.map((x, j) => ({ ...x, correcta: j === k })) })} />
                  <input className="entrada" disabled={bloqueado} maxLength={MAX_OPCION + 10} value={o.texto} placeholder={`Opción ${k + 1}`} aria-label={`Texto de la opción ${k + 1} de la pregunta ${i + 1}`}
                    onChange={(e) => cambiar(i, { ...p, opciones: p.opciones.map((x, j) => (j === k ? { ...x, texto: e.target.value } : x)) })} />
                  {p.opciones.length > 2 ? <button className="btn chico sec" disabled={bloqueado} onClick={() => cambiar(i, { ...p, opciones: p.opciones.filter((_, j) => j !== k).map((x, j, a) => (a.some((y) => y.correcta) ? x : { ...x, correcta: j === 0 })) })} aria-label={`Quitar la opción ${k + 1} de la pregunta ${i + 1}`}>✕</button> : null}
                </div>
              ))}
              {p.opciones.length < 6 ? <button className="btn chico sec" disabled={bloqueado} onClick={() => cambiar(i, { ...p, opciones: [...p.opciones, { texto: "", correcta: false }] })} aria-label={`Agregar opción a la pregunta ${i + 1}`}>Agregar opción</button> : null}
            </>
          ) : null}
        </article>
      ))}
      {ps.length < MAX_PREGUNTAS && !bloqueado ? (
        <div className="fila">
          <button className="btn chico" onClick={() => setPs([...ps, preguntaNueva("multiple")])}>Agregar opción múltiple</button>
          <button className="btn chico" onClick={() => setPs([...ps, preguntaNueva("desarrollo")])}>Agregar a desarrollar</button>
        </div>
      ) : null}
      {!bloqueado ? <button className="btn" disabled={ocupado} onClick={guardar}>{ocupado ? "Guardando…" : "Guardar cuestionario"}</button> : null}
    </Marco>
  );
}

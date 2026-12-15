import { useCallback, useEffect, useState } from "react";
import { fechaCorta } from "../lib/calendario";
import { hoyLocal } from "../lib/entregas";
import { ETIQUETA_ESTADO, MAX_NOMBRE_SUBTEMA, MAX_NOMBRE_UNIDAD, errorSubtema, errorUnidad, estadoUnidad, ordenarUnidades, resumenAutoevaluacion, textoNivel, type Autoeval, type Repaso, type Unidad } from "../lib/recorrido";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

type Subtema = { id: string; unidad_id: string; orden: number; nombre: string };
type Alumno = { id: string; apodo: string };
type Edicion = { id?: string; nombre: string; inicio: string; fin: string };

export function DocenteRecorrido({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const hoy = hoyLocal();
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [subtemas, setSubtemas] = useState<Subtema[]>([]);
  const [autos, setAutos] = useState<Autoeval[]>([]);
  const [repasos, setRepasos] = useState<Repaso[]>([]);
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [ed, setEd] = useState<Edicion | null>(null);
  const [nuevoSub, setNuevoSub] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
    const curso = (m.data as { curso_id: string } | null)?.curso_id;
    if (m.error || !curso) return setMsg({ t: "error", x: "No se pudo cargar el recorrido." });
    const [u, s, a, r, e] = await Promise.all([
      supabase!.from("unidades").select("id,materia_id,orden,nombre,fecha_inicio,fecha_fin").eq("materia_id", materia.id),
      supabase!.from("subtemas").select("id,unidad_id,orden,nombre").order("orden"),
      supabase!.from("autoevaluaciones").select("unidad_id,estudiante_id,nivel"),
      supabase!.from("repasos").select("subtema_id,estudiante_id"),
      supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", curso).order("apodo"),
    ]);
    if (u.error || s.error || a.error || r.error || e.error) return setMsg({ t: "error", x: "No se pudo cargar el recorrido." });
    const us = (u.data ?? []) as Unidad[];
    setUnidades(us);
    setSubtemas(((s.data ?? []) as Subtema[]).filter((x) => us.some((y) => y.id === x.unidad_id)));
    setAutos(((a.data ?? []) as Autoeval[]).filter((x) => us.some((y) => y.id === x.unidad_id)));
    setRepasos((r.data ?? []) as Repaso[]);
    setAlumnos(((e.data ?? []) as (Alumno & { estado: string })[]).filter((x) => x.estado === "aprobado"));
  }, [materia.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function guardar() {
    if (!ed) return;
    const err = errorUnidad(ed.nombre, ed.inicio, ed.fin);
    if (err) return setMsg({ t: "error", x: err });
    setOcupado(true); setMsg(null);
    const datos = { nombre: ed.nombre.trim(), fecha_inicio: ed.inicio || null, fecha_fin: ed.fin || null };
    const r = ed.id ? await supabase!.from("unidades").update(datos).eq("id", ed.id).select()
      : await supabase!.from("unidades").insert({ materia_id: materia.id, orden: unidades.length + 1, ...datos });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: r.error.message.includes("40 unidades") ? "Hasta 40 unidades por materia." : "No se pudo guardar la unidad." });
    setEd(null); setMsg({ t: "ok", x: "Unidad guardada." }); await cargar();
  }
  async function borrar(u: Unidad) {
    if (!confirm(`¿Borrar la unidad "${u.nombre}" con sus subtemas? No se puede deshacer.`)) return;
    const r = await supabase!.from("unidades").delete().eq("id", u.id).select();
    if (r.error) return setMsg({ t: "error", x: r.error.message.includes("autoevaluaciones") ? "Esa unidad ya tiene autoevaluaciones de estudiantes: no se puede borrar." : "No se pudo borrar la unidad." });
    setMsg({ t: "ok", x: "Unidad borrada." }); await cargar();
  }
  async function agregarSub(u: Unidad) {
    const n = nuevoSub[u.id] ?? "";
    const err = errorSubtema(n);
    if (err) return setMsg({ t: "error", x: err });
    const r = await supabase!.from("subtemas").insert({ unidad_id: u.id, orden: subtemas.filter((s) => s.unidad_id === u.id).length + 1, nombre: n.trim() });
    if (r.error) return setMsg({ t: "error", x: r.error.message.includes("40 subtemas") ? "Hasta 40 subtemas por unidad." : "No se pudo guardar el subtema." });
    setNuevoSub({ ...nuevoSub, [u.id]: "" }); setMsg(null); await cargar();
  }
  async function borrarSub(s: Subtema) {
    if (!confirm(`¿Borrar el subtema "${s.nombre}"? Se pierden los repasos que marcaron los estudiantes.`)) return;
    const r = await supabase!.from("subtemas").delete().eq("id", s.id).select();
    setMsg(r.error ? { t: "error", x: "No se pudo borrar el subtema." } : null); await cargar();
  }
  const apodo = (id: string) => alumnos.find((a) => a.id === id)?.apodo ?? "Estudiante";

  return (
    <Marco titulo={`Recorrido · ${materia.nombre}`}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p className="suave">Cada unidad tiene fechas y subtemas. Cuando pasa la fecha de fin, los estudiantes pueden autoevaluarse de 1 a 5 y marcar subtemas a repasar.</p>
      {ed ? (
        <form className="curso" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <h2>{ed.id ? "Editar unidad" : "Nueva unidad"}</h2>
          <input className="entrada" value={ed.nombre} maxLength={MAX_NOMBRE_UNIDAD} placeholder="Nombre de la unidad" aria-label="Nombre de la unidad" onChange={(e) => setEd({ ...ed, nombre: e.target.value })} />
          <label className="fila"><span>Empieza</span><input className="entrada" type="date" value={ed.inicio} aria-label="Inicio de la unidad" onChange={(e) => setEd({ ...ed, inicio: e.target.value })} /></label>
          <label className="fila"><span>Termina</span><input className="entrada" type="date" value={ed.fin} aria-label="Fin de la unidad" onChange={(e) => setEd({ ...ed, fin: e.target.value })} /></label>
          <button className="btn" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar unidad"}</button>
          <button type="button" className="btn sec" onClick={() => setEd(null)}>Cancelar</button>
        </form>
      ) : <button className="btn" onClick={() => { setMsg(null); setEd({ nombre: "", inicio: "", fin: "" }); }}>Nueva unidad</button>}
      {unidades.length === 0 ? <p className="suave">Todavía no hay unidades en esta materia.</p> : ordenarUnidades(unidades).map((u) => {
        const subs = subtemas.filter((s) => s.unidad_id === u.id);
        const res = resumenAutoevaluacion(u.id, subtemas, autos, repasos);
        return (
          <article className="curso" key={u.id} aria-label={`Unidad ${u.nombre}`}>
            <div className="fila"><b>{u.nombre}</b><span className="chip">{ETIQUETA_ESTADO[estadoUnidad(u, hoy)]}</span></div>
            <small className="suave">{u.fecha_inicio ? fechaCorta(u.fecha_inicio) : "sin inicio"} al {u.fecha_fin ? fechaCorta(u.fecha_fin) : "sin fin"}</small>
            <div className="fila">
              <button className="btn chico sec" onClick={() => setEd({ id: u.id, nombre: u.nombre, inicio: u.fecha_inicio ?? "", fin: u.fecha_fin ?? "" })} aria-label={`Editar la unidad ${u.nombre}`}>Editar</button>
              <button className="btn chico sec" onClick={() => borrar(u)} aria-label={`Borrar la unidad ${u.nombre}`}>Borrar</button>
            </div>
            <ul>{subs.map((s) => (
              <li key={s.id}>{s.nombre} <button className="mini" onClick={() => borrarSub(s)} aria-label={`Borrar el subtema ${s.nombre}`}>✕</button>
                {res.respondieron ? <small className="suave"> · {res.porSubtema.find((x) => x.subtema_id === s.id)?.estudiantes.length ?? 0} a repasar</small> : null}</li>
            ))}</ul>
            <div className="fila">
              <input className="entrada" value={nuevoSub[u.id] ?? ""} maxLength={MAX_NOMBRE_SUBTEMA} placeholder="Nuevo subtema" aria-label={`Nuevo subtema de ${u.nombre}`} onChange={(e) => setNuevoSub({ ...nuevoSub, [u.id]: e.target.value })} />
              <button className="btn chico" onClick={() => agregarSub(u)} aria-label={`Agregar subtema a ${u.nombre}`}>Agregar</button>
            </div>
            <p aria-label={`Autoevaluaciones de ${u.nombre}`}><b>Autoevaluaciones:</b> {res.respondieron} de {alumnos.length} respondieron{res.promedio !== null ? ` · promedio ${String(res.promedio).replace(".", ",")} (${textoNivel(Math.round(res.promedio))})` : ""}</p>
            {res.respondieron ? (
              <details>
                <summary>Ver por estudiante</summary>
                {autos.filter((a) => a.unidad_id === u.id).map((a) => (
                  <div key={a.estudiante_id}><b>{apodo(a.estudiante_id)}</b>: {a.nivel} · {textoNivel(a.nivel)}
                    {repasos.filter((r) => r.estudiante_id === a.estudiante_id && subs.some((s) => s.id === r.subtema_id)).length ? ` · repasar: ${repasos.filter((r) => r.estudiante_id === a.estudiante_id).map((r) => subs.find((s) => s.id === r.subtema_id)?.nombre).filter(Boolean).join(", ")}` : ""}</div>
                ))}
              </details>
            ) : null}
          </article>
        );
      })}
    </Marco>
  );
}

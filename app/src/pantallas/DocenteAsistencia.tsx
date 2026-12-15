import { useCallback, useEffect, useState } from "react";
import { ESTADOS_ASISTENCIA, ETIQUETA_ASISTENCIA, esIso, fechaLarga, fechaCorta, type EstadoAsistencia } from "../lib/calendario";
import { hoyLocal } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

type Alumno = { id: string; apodo: string; estado: string };
type Marca = { estudiante_id: string; estado: string };
type AvisoA = { estudiante_id: string; fecha: string; tipo: string };
const CONOCIDOS: [string, string][] = [
  ["Ese día no hay clase", "Ese día está marcado sin clase."], ["todavía no llegó", "No se puede marcar un día que todavía no llegó."],
  ["demasiado antigua", "La fecha es demasiado antigua."], ["no es de esta materia", "Ese estudiante no es de esta materia."], ["Sin permiso", "No tenés permiso para marcar esta materia."],
];

export function DocenteAsistencia({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const hoy = hoyLocal();
  const [fecha, setFecha] = useState(hoy);
  const [curso, setCurso] = useState<string | null>(null);
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [avisos, setAvisos] = useState<AvisoA[]>([]);
  const [sinClase, setSinClase] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    void (async () => {
      const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
      const c = (m.data as { curso_id: string } | null)?.curso_id;
      if (m.error || !c) { setCargando(false); return setMsg({ t: "error", x: "No se pudo cargar la asistencia." }); }
      setCurso(c);
      const a = await supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", c).order("apodo");
      if (a.error) { setCargando(false); return setMsg({ t: "error", x: "No se pudo cargar la asistencia." }); }
      setAlumnos(((a.data ?? []) as Alumno[]).filter((x) => x.estado === "aprobado"));
    })();
  }, [materia.id]);

  const cargarDia = useCallback(async () => {
    if (!curso) return;
    const [a, v, s] = await Promise.all([
      supabase!.from("asistencias").select("estudiante_id,estado").eq("materia_id", materia.id).eq("fecha", fecha),
      supabase!.from("avisos_asistencia").select("estudiante_id,fecha,tipo").eq("materia_id", materia.id).order("fecha"),
      supabase!.from("dias_sin_clase").select("motivo").eq("curso_id", curso).eq("fecha", fecha).maybeSingle(),
    ]);
    setCargando(false);
    if (a.error || v.error || s.error) return setMsg({ t: "error", x: "No se pudo cargar la asistencia." });
    setMarcas((a.data ?? []) as Marca[]); setAvisos((v.data ?? []) as AvisoA[]);
    setSinClase((s.data as { motivo: string } | null)?.motivo ?? null);
  }, [curso, materia.id, fecha]);
  useEffect(() => { void cargarDia(); }, [cargarDia]);

  const errorDe = (m: string) => CONOCIDOS.find(([k]) => m.includes(k))?.[1] ?? "No se pudo guardar la asistencia.";
  const estadoDe = (id: string) => marcas.find((m) => m.estudiante_id === id)?.estado;
  async function marcar(a: Alumno, estado: EstadoAsistencia) {
    setMsg(null);
    const r = await supabase!.rpc("marcar_asistencia", { p_materia: materia.id, p_estudiante: a.id, p_fecha: fecha, p_estado: estado });
    if (r.error) setMsg({ t: "error", x: errorDe(r.error.message) });
    await cargarDia();
  }
  async function borrar(a: Alumno) {
    setMsg(null);
    const r = await supabase!.rpc("borrar_asistencia", { p_materia: materia.id, p_estudiante: a.id, p_fecha: fecha });
    if (r.error) setMsg({ t: "error", x: "No se pudo borrar la marca." });
    await cargarDia();
  }
  async function presentes() {
    const faltan = alumnos.filter((a) => !estadoDe(a.id));
    if (faltan.length === 0) return setMsg({ t: "info", x: "Ya están todos marcados." });
    setOcupado(true); setMsg(null);
    for (const a of faltan) {
      const r = await supabase!.rpc("marcar_asistencia", { p_materia: materia.id, p_estudiante: a.id, p_fecha: fecha, p_estado: "P" });
      if (r.error) { setOcupado(false); await cargarDia(); return setMsg({ t: "error", x: errorDe(r.error.message) }); }
    }
    setOcupado(false); await cargarDia();
    setMsg({ t: "ok", x: `${faltan.length} marcado${faltan.length > 1 ? "s" : ""} como presente${faltan.length > 1 ? "s" : ""}.` });
  }
  const apodo = (id: string) => alumnos.find((a) => a.id === id)?.apodo ?? "Estudiante";
  const delDia = (id: string) => avisos.find((v) => v.estudiante_id === id && v.fecha === fecha);
  const proximos = avisos.filter((v) => v.fecha >= hoy);
  const bloqueado = Boolean(sinClase) || fecha > hoy || !esIso(fecha);

  return (
    <Marco titulo={`Asistencia · ${materia.nombre}`}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <label className="fila"><span>Día</span>
        <input className="entrada" type="date" value={fecha} max={hoy} aria-label="Día de la asistencia" onChange={(e) => setFecha(e.target.value)} />
      </label>
      <p><b>{fechaLarga(fecha)}</b></p>
      {sinClase ? <Aviso tipo="info">Ese día no hay clase: {sinClase}.</Aviso> : null}
      {!esIso(fecha) ? <Aviso tipo="info">Elegí un día.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : alumnos.length === 0 ? <p className="suave">Todavía no hay estudiantes aprobados en este curso.</p> : (
        <>
          <button className="btn chico" disabled={bloqueado || ocupado} onClick={presentes}>Marcar presentes a quienes faltan marcar</button>
          {alumnos.map((a) => {
            const e = estadoDe(a.id); const av = delDia(a.id);
            return (
              <div className="curso" key={a.id}>
                <div className="fila"><b>{a.apodo}</b>{av ? <span className="chip a_corregir">Avisó: {av.tipo === "tarde" ? "llega tarde" : "falta"}</span> : null}</div>
                <div className="fila">
                  {ESTADOS_ASISTENCIA.map((s) => (
                    <button key={s} className={`btn chico${e === s ? "" : " sec"}`} disabled={bloqueado} aria-pressed={e === s}
                      aria-label={`Marcar ${a.apodo} ${ETIQUETA_ASISTENCIA[s]}`} onClick={() => marcar(a, s)}>{s}</button>
                  ))}
                  {e ? <button className="btn chico sec" disabled={bloqueado} onClick={() => borrar(a)} aria-label={`Borrar la marca de ${a.apodo}`}>Borrar</button> : null}
                </div>
              </div>
            );
          })}
          <small className="suave">P presente · A ausente · T tarde · J justificada. Cada toque se guarda en el momento.</small>
        </>
      )}
      <h2>Avisos de los estudiantes</h2>
      {proximos.length === 0 ? <p className="suave">No hay avisos próximos.</p> : proximos.map((v, i) => (
        <div key={i}>{fechaCorta(v.fecha)} · <b>{apodo(v.estudiante_id)}</b> · {v.tipo === "tarde" ? "llega tarde" : "falta"}</div>
      ))}
    </Marco>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AVATARES_DOCENTE, CLAVES_ICONO, XP_LOGRO_DOCENTE, iconoLogro, rpcSeguro } from "../lib/gamificacion";
import { supabase } from "../lib/supabase";
import { Avatar } from "./Avatar";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

type Logro = { id: string; nombre: string; descripcion: string; icono: string; xp: number };
type Alumno = { id: string; apodo: string };

// Logros propios del curso: el docente los crea (con XP entre valores fijos) y los otorga a mano.
export function DocenteLogros({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const [curso, setCurso] = useState("");
  const [lista, setLista] = useState<Logro[]>([]);
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [ganados, setGanados] = useState<{ logro_id: string; estudiante_id: string }[]>([]);
  const [nombre, setNombre] = useState(""); const [desc, setDesc] = useState(""); const [icono, setIcono] = useState("estrella"); const [xp, setXp] = useState(100);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ t: "ok" | "error"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mio, setMio] = useState("");

  const cargar = useCallback(async () => {
    const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
    const c = (m.data as { curso_id: string } | null)?.curso_id;
    if (m.error || !c) return setMsg({ t: "error", x: "No se pudieron cargar los logros." });
    setCurso(c);
    const [l, a, g] = await Promise.all([
      supabase!.from("logros_def").select("id,curso_id,nombre,descripcion,icono,xp").eq("curso_id", c),
      supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", c).order("apodo"),
      supabase!.from("logros_ganados").select("logro_id,estudiante_id"),
    ]);
    if (l.error || a.error || g.error) return setMsg({ t: "error", x: "No se pudieron cargar los logros." });
    setLista((l.data ?? []) as Logro[]);
    setAlumnos(((a.data ?? []) as (Alumno & { estado: string })[]).filter((x) => x.estado === "aprobado"));
    setGanados((g.data ?? []) as { logro_id: string; estudiante_id: string }[]);
  }, [materia.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function crear(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    if (!nombre.trim() || nombre.trim().length > 40) return setMsg({ t: "error", x: "El nombre va de 1 a 40 caracteres." });
    if (!desc.trim() || desc.trim().length > 120) return setMsg({ t: "error", x: "La descripción va de 1 a 120 caracteres." });
    setOcupado(true);
    const r = await rpcSeguro("crear_logro_docente", { p_curso: curso, p_nombre: nombre.trim(), p_descripcion: desc.trim(), p_icono: icono, p_xp: xp });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: "No se pudo crear el logro (hasta 30 por curso)." });
    setNombre(""); setDesc(""); setMsg({ t: "ok", x: "Logro creado. Los estudiantes lo ven bloqueado hasta que se lo otorgues." }); await cargar();
  }
  async function otorgar(l: Logro) {
    const est = sel[l.id];
    if (!est) return setMsg({ t: "error", x: "Elegí a quién se lo otorgás." });
    const r = await rpcSeguro("otorgar_logro", { p_logro: l.id, p_estudiante: est });
    setMsg(r.error ? { t: "error", x: "No se pudo otorgar (puede que ya lo tenga)." } : { t: "ok", x: `Logro "${l.nombre}" otorgado.` }); await cargar();
  }
  async function borrar(l: Logro) {
    if (!confirm(`¿Borrar el logro "${l.nombre}"?`)) return;
    const r = await rpcSeguro("borrar_logro_docente", { p_logro: l.id });
    setMsg(r.error ? { t: "error", x: "No se pudo borrar: si alguien ya lo ganó, queda." } : { t: "ok", x: "Logro borrado." }); await cargar();
  }
  async function avatar(id: string) {
    const r = await rpcSeguro("elegir_avatar_docente", { p_avatar: id });
    if (!r.error) setMio(id);
    setMsg(r.error ? { t: "error", x: "No se pudo cambiar tu avatar." } : { t: "ok", x: "Avatar actualizado." });
  }

  return (
    <Marco titulo={`Logros · ${materia.curso}`}>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p className="suave">Los logros del sistema (tareas, racha, asistencia, autoevaluaciones y ranking) se ganan solos. Acá armás los tuyos y los otorgás a mano.</p>
      <h2>Tu avatar</h2>
      <div className="avatares">{AVATARES_DOCENTE.map((a) => <button key={a.id} className={`av-op${mio === a.id ? " on" : ""}`} aria-label={`Avatar de docente ${a.id}`} onClick={() => avatar(a.id)}><Avatar id={a.id} tam={40} /></button>)}</div>
      <h2>Nuevo logro</h2>
      <form className="curso" onSubmit={crear}>
        <input className="entrada" value={nombre} maxLength={40} placeholder="Nombre" aria-label="Nombre del logro" onChange={(e) => setNombre(e.target.value)} />
        <input className="entrada" value={desc} maxLength={120} placeholder="Descripción corta" aria-label="Descripción del logro" onChange={(e) => setDesc(e.target.value)} />
        <select className="entrada" value={icono} aria-label="Ícono del logro" onChange={(e) => setIcono(e.target.value)}>{CLAVES_ICONO.map((k) => <option key={k} value={k}>{iconoLogro(k)} {k}</option>)}</select>
        <select className="entrada" value={xp} aria-label="XP del logro" onChange={(e) => setXp(Number(e.target.value))}>{XP_LOGRO_DOCENTE.map((v) => <option key={v} value={v}>{v} XP</option>)}</select>
        <button className="btn" disabled={ocupado}>{ocupado ? "Creando…" : "Crear logro"}</button>
      </form>
      <h2>Logros del curso</h2>
      {lista.length === 0 ? <p className="suave">Todavía no creaste logros propios.</p> : lista.map((l) => (
        <article className="curso" key={l.id} aria-label={`Logro ${l.nombre}`}>
          <div className="fila"><b>{iconoLogro(l.icono)} {l.nombre}</b><span className="chip">{l.xp} XP</span></div>
          <small className="suave">{l.descripcion} · lo tienen {ganados.filter((g) => g.logro_id === l.id).length}</small>
          <div className="fila">
            <select className="entrada" value={sel[l.id] ?? ""} aria-label={`Estudiante para ${l.nombre}`} onChange={(e) => setSel({ ...sel, [l.id]: e.target.value })}>
              <option value="">Elegí un estudiante</option>
              {alumnos.filter((a) => !ganados.some((g) => g.logro_id === l.id && g.estudiante_id === a.id)).map((a) => <option key={a.id} value={a.id}>{a.apodo}</option>)}
            </select>
            <button className="btn chico" onClick={() => otorgar(l)} aria-label={`Otorgar ${l.nombre}`}>Otorgar</button>
            <button className="btn chico sec" onClick={() => borrar(l)} aria-label={`Borrar el logro ${l.nombre}`}>Borrar</button>
          </div>
        </article>
      ))}
    </Marco>
  );
}

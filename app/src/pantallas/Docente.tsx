import { useCallback, useEffect, useState, type FormEvent } from "react";
import { reiniciarPin } from "../lib/ingreso";
import { CLAVE_ANON, URL_SUPABASE, supabase } from "../lib/supabase";
import { useSesion } from "../sesion";
import { Aviso, Marco } from "./Marco";
import { DocenteAnuncios, type CursoAnuncios } from "./DocenteAnuncios";
import { DocenteDiasSinClase } from "./DocenteDiasSinClase";
import { DocenteTareas, type MateriaAbierta } from "./DocenteTareas";

type Alumno = { id: string; apodo: string; estado: "pendiente" | "aprobado" | "baja"; curso_id: string };
type Curso = { id: string; nombre: string };
type Materia = { id: string; curso_id: string; nombre: string; color: string };
const COLORES = ["lila", "rosa", "celeste", "menta", "durazno", "amarillo"] as const;

export function Docente() {
  const { salir } = useSesion();
  const [alumnos, setAlumnos] = useState<Alumno[]>([]); const [cursos, setCursos] = useState<Curso[]>([]); const [materias, setMaterias] = useState<Materia[]>([]);
  const [abierta, setAbierta] = useState<MateriaAbierta | null>(null);
  const [anuncios, setAnuncios] = useState<CursoAnuncios | null>(null);
  const [diasSinClase, setDiasSinClase] = useState<{ id: string; nombre: string } | null>(null);
  const [nuevoCurso, setNuevoCurso] = useState(""); const [nuevaMateria, setNuevaMateria] = useState<Record<string, { nombre: string; color: string }>>({});
  const [editando, setEditando] = useState<{ id: string; nombre: string; color: string } | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);

  const cargar = useCallback(async () => {
    const a = await supabase!.from("estudiantes").select("id,apodo,estado,curso_id").order("apodo");
    const c = await supabase!.from("cursos").select("id,nombre").order("nombre");
    const m = await supabase!.from("materias").select("id,curso_id,nombre,color").order("nombre");
    if (a.error || c.error || m.error) return setMsg({ t: "error", x: "No se pudieron cargar los datos." });
    setAlumnos((a.data ?? []) as Alumno[]); setCursos((c.data ?? []) as Curso[]); setMaterias((m.data ?? []) as Materia[]);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function estado(a: Alumno, nuevo: "aprobado" | "baja") {
    if (nuevo === "baja" && !confirm(`¿Dar de baja a ${a.apodo}?`)) return;
    const r = await supabase!.rpc("cambiar_estado_estudiante", { p_estudiante: a.id, p_estado: nuevo });
    setMsg(r.error ? { t: "error", x: "No se pudo cambiar el estado." } : { t: "ok", x: `${a.apodo}: ${nuevo}.` });
    await cargar();
  }
  async function reiniciar(a: Alumno) {
    if (!confirm(`¿Reiniciar el PIN de ${a.apodo}? Se cierran sus sesiones y recibe un PIN temporal.`)) return;
    const { data } = await supabase!.auth.getSession();
    const r = await reiniciarPin({ url: URL_SUPABASE!, claveAnon: CLAVE_ANON! }, data.session!.access_token, a.id);
    setMsg(r.ok
      ? { t: "info", x: `PIN temporal de ${a.apodo}: ${r.data.pin_temporal} (vale ${r.data.vence_en_horas} horas). Pasáselo en persona: no se vuelve a mostrar.` }
      : { t: "error", x: r.error });
  }
  async function codigo(c: Curso) {
    const r = await supabase!.rpc("generar_codigo", { p_curso: c.id });
    setMsg(r.error ? { t: "error", x: "No se pudo generar el código." } : { t: "info", x: `Código de ${c.nombre}: ${r.data} (vale 7 días; reemplaza al anterior).` });
  }
  async function crearCurso(ev: FormEvent) {
    ev.preventDefault();
    const nombre = nuevoCurso.trim();
    if (!nombre) return setMsg({ t: "error", x: "Escribí el nombre del curso." });
    const r = await supabase!.rpc("crear_curso", { p_nombre: nombre });
    if (r.error) return setMsg({ t: "error", x: "No se pudo crear el curso. Revisá el nombre (hasta 80 caracteres)." });
    setNuevoCurso(""); setMsg({ t: "ok", x: `Curso creado: ${nombre}. Generá su código para que los estudiantes se anoten.` });
    await cargar();
  }
  async function crearMateria(c: Curso, ev: FormEvent) {
    ev.preventDefault();
    const f = nuevaMateria[c.id] ?? { nombre: "", color: "lila" };
    const nombre = f.nombre.trim();
    if (!nombre) return setMsg({ t: "error", x: "Escribí el nombre de la materia." });
    const r = await supabase!.from("materias").insert({ curso_id: c.id, nombre, color: f.color });
    if (r.error) {
      return setMsg({ t: "error", x: r.error.code === "23505" ? "Ya hay una materia con ese nombre en este curso." : "No se pudo crear la materia." });
    }
    setNuevaMateria({ ...nuevaMateria, [c.id]: { nombre: "", color: f.color } });
    setMsg({ t: "ok", x: `Materia creada: ${nombre}.` });
    await cargar();
  }
  async function guardarMateria(ev: FormEvent) {
    ev.preventDefault();
    if (!editando) return;
    const nombre = editando.nombre.trim();
    if (!nombre) return setMsg({ t: "error", x: "Escribí el nombre de la materia." });
    const r = await supabase!.from("materias").update({ nombre, color: editando.color }).eq("id", editando.id).select("id");
    if (r.error || !r.data || r.data.length === 0) {
      return setMsg({ t: "error", x: r.error?.code === "23505" ? "Ya hay una materia con ese nombre en este curso." : "No se pudo guardar la materia." });
    }
    setEditando(null); setMsg({ t: "ok", x: `Materia actualizada: ${nombre}.` });
    await cargar();
  }
  async function borrarMateria(m: { id: string; nombre: string }) {
    if (!confirm(`¿Borrar la materia "${m.nombre}"? Solo se puede si no tiene tareas. Se borran también sus anuncios. No se puede deshacer.`)) return;
    const r = await supabase!.from("materias").delete().eq("id", m.id).select("id");
    if (r.error || !r.data || r.data.length === 0) {
      return setMsg({ t: "error", x: r.error?.code === "23503"
        ? `"${m.nombre}" tiene tareas o notas, así que no se puede borrar. Eliminá primero sus borradores; las tareas publicadas se conservan.`
        : "No se pudo borrar la materia." });
    }
    setEditando(null); setMsg({ t: "ok", x: `Materia borrada: ${m.nombre}.` });
    await cargar();
  }
  async function desbloquear(a: Alumno) {
    const r = await supabase!.rpc("desbloquear_ingreso", { p_estudiante: a.id });
    setMsg(r.error ? { t: "error", x: "No se pudo desbloquear." } : { t: "ok", x: `${a.apodo} desbloqueado.` });
  }

  if (diasSinClase) return <DocenteDiasSinClase curso={diasSinClase} onVolver={() => setDiasSinClase(null)} />;
  if (anuncios) return <DocenteAnuncios curso={anuncios} onVolver={() => setAnuncios(null)} />;
  if (abierta) return <DocenteTareas materia={abierta} onVolver={() => { setAbierta(null); void cargar(); }} />;

  return (
    <Marco titulo="Panel docente">
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <h2>Cursos</h2>
      <form className="fila" onSubmit={crearCurso}>
        <input className="entrada" value={nuevoCurso} onChange={(e) => setNuevoCurso(e.target.value)} maxLength={80} placeholder="Nuevo curso (ej.: 4.º A Electrónica)" aria-label="Nombre del curso nuevo" />
        <button className="btn chico">Crear curso</button>
      </form>
      {cursos.length === 0 ? <p className="suave">Todavía no hay cursos.</p> : cursos.map((c) => {
        const mats = materias.filter((m) => m.curso_id === c.id);
        const f = nuevaMateria[c.id] ?? { nombre: "", color: "lila" };
        return (
          <div className="curso" key={c.id}>
            <div className="fila"><b>{c.nombre}</b><span><button className="btn chico sec" onClick={() => setDiasSinClase({ id: c.id, nombre: c.nombre })}>Días sin clase</button> <button className="btn chico sec" onClick={() => setAnuncios({ id: c.id, nombre: c.nombre, materias: mats.map((m) => ({ id: m.id, nombre: m.nombre })) })}>Anuncios</button> <button className="btn chico" onClick={() => codigo(c)}>Generar código</button></span></div>
            <div className="materias">
              {mats.length === 0 ? <span className="suave">Sin materias todavía.</span> : mats.map((m) => (
                <span className="matfila" key={m.id}>
                  <button className={`mat ${m.color}`} title="Ver y crear tareas" onClick={() => setAbierta({ id: m.id, nombre: m.nombre, color: m.color, curso: c.nombre })}>{m.nombre} →</button>
                  <button className="mini" title="Corregir nombre o color" aria-label={`Editar la materia ${m.nombre}`}
                    onClick={() => setEditando({ id: m.id, nombre: m.nombre, color: m.color })}>✎</button>
                </span>
              ))}
            </div>
            {editando && mats.some((m) => m.id === editando.id) ? (
              <form className="fila" onSubmit={guardarMateria}>
                <input className="entrada" value={editando.nombre} maxLength={60} aria-label="Nombre de la materia"
                  onChange={(e) => setEditando({ ...editando, nombre: e.target.value })} />
                <select className="entrada corta" value={editando.color} aria-label="Color de la materia a editar"
                  onChange={(e) => setEditando({ ...editando, color: e.target.value })}>
                  {COLORES.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <button className="btn chico">Guardar</button>
                <button type="button" className="btn chico sec" onClick={() => setEditando(null)}>Cancelar</button>
                <button type="button" className="btn chico sec" onClick={() => borrarMateria(editando)}>Borrar materia</button>
              </form>
            ) : null}
            <form className="fila" onSubmit={(e) => crearMateria(c, e)}>
              <input className="entrada" value={f.nombre} maxLength={60} placeholder="Nueva materia" aria-label={`Nombre de la materia nueva de ${c.nombre}`}
                onChange={(e) => setNuevaMateria({ ...nuevaMateria, [c.id]: { ...f, nombre: e.target.value } })} />
              <select className="entrada corta" value={f.color} aria-label="Color de la materia"
                onChange={(e) => setNuevaMateria({ ...nuevaMateria, [c.id]: { ...f, color: e.target.value } })}>
                {COLORES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <button className="btn chico sec">Agregar materia</button>
            </form>
          </div>
        );
      })}
      <h2>Estudiantes</h2>
      {alumnos.length === 0 ? <p className="suave">Todavía no hay estudiantes anotados.</p> : alumnos.map((a) => (
        <div className="fila" key={a.id}>
          <span><b>{a.apodo}</b> <em className={`chip ${a.estado}`}>{a.estado}</em></span>
          <span className="acciones">
            {a.estado !== "aprobado" ? <button className="btn chico" onClick={() => estado(a, "aprobado")}>Aprobar</button> : null}
            {a.estado !== "baja" ? <button className="btn chico sec" onClick={() => estado(a, "baja")}>Baja</button> : null}
            <button className="btn chico sec" onClick={() => desbloquear(a)}>Desbloquear</button>
            <button className="btn chico sec" onClick={() => reiniciar(a)}>Reiniciar PIN</button>
          </span>
        </div>
      ))}
      <button className="btn sec" onClick={salir}>Salir</button>
    </Marco>
  );
}

import { useCallback, useEffect, useState } from "react";
import { reiniciarPin } from "../lib/ingreso";
import { CLAVE_ANON, URL_SUPABASE, supabase } from "../lib/supabase";
import { useSesion } from "../sesion";
import { Aviso, Marco } from "./Marco";

type Alumno = { id: string; apodo: string; estado: "pendiente" | "aprobado" | "baja"; curso_id: string };
type Curso = { id: string; nombre: string };

export function Docente() {
  const { salir } = useSesion();
  const [alumnos, setAlumnos] = useState<Alumno[]>([]); const [cursos, setCursos] = useState<Curso[]>([]);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);

  const cargar = useCallback(async () => {
    const a = await supabase!.from("estudiantes").select("id,apodo,estado,curso_id").order("apodo");
    const c = await supabase!.from("cursos").select("id,nombre").order("nombre");
    if (a.error || c.error) return setMsg({ t: "error", x: "No se pudieron cargar los datos." });
    setAlumnos((a.data ?? []) as Alumno[]); setCursos((c.data ?? []) as Curso[]);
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
  async function desbloquear(a: Alumno) {
    const r = await supabase!.rpc("desbloquear_ingreso", { p_estudiante: a.id });
    setMsg(r.error ? { t: "error", x: "No se pudo desbloquear." } : { t: "ok", x: `${a.apodo} desbloqueado.` });
  }

  return (
    <Marco titulo="Panel docente">
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <h2>Cursos</h2>
      {cursos.length === 0 ? <p className="suave">Todavía no hay cursos.</p> : cursos.map((c) => (
        <div className="fila" key={c.id}><b>{c.nombre}</b><button className="btn chico" onClick={() => codigo(c)}>Generar código</button></div>
      ))}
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

import { useCallback, useEffect, useState } from "react";
import { EXTENSIONES, MAX_ARCHIVOS, nombreSeguro, tamano, validarArchivos } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";

type Archivo = { id: string; archivo: string; nombre: string | null };

// Material que el docente suma a una tarea (consignas, plantillas, apuntes). Hasta 3 archivos de 10 MB.
export function DocenteMaterial({ tarea, materia, onVolver }: { tarea: { id: string; titulo: string }; materia: MateriaAbierta; onVolver(): void }) {
  const [lista, setLista] = useState<Archivo[]>([]);
  const [elegidos, setElegidos] = useState<File[]>([]);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await supabase!.from("tarea_archivos").select("id,archivo,nombre").eq("tarea_id", tarea.id);
    if (r.error) return setMsg({ t: "error", x: "No se pudo cargar el material." });
    setLista((r.data ?? []) as Archivo[]);
  }, [tarea.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function subir() {
    const problema = validarArchivos(elegidos);
    if (problema) return setMsg({ t: "error", x: problema });
    if (lista.length + elegidos.length > MAX_ARCHIVOS) return setMsg({ t: "error", x: `Cada tarea tiene hasta ${MAX_ARCHIVOS} archivos de material (ya hay ${lista.length}).` });
    setOcupado(true); setMsg(null);
    const ts = Date.now();
    for (let i = 0; i < elegidos.length; i++) {
      const f = elegidos[i];
      const ruta = `${materia.id}/${tarea.id}/${ts}-${i}-${nombreSeguro(f.name)}`;
      const s = await supabase!.storage.from("material").upload(ruta, f, { upsert: false });
      if (s.error) { setOcupado(false); await cargar(); return setMsg({ t: "error", x: `No se pudo subir "${f.name}". Probá de nuevo.` }); }
      const r = await supabase!.from("tarea_archivos").insert({ tarea_id: tarea.id, archivo: ruta, nombre: f.name });
      if (r.error) { setOcupado(false); await cargar(); return setMsg({ t: "error", x: `No se pudo guardar "${f.name}" en la tarea.` }); }
    }
    setOcupado(false); setElegidos([]); setMsg({ t: "ok", x: "Material subido. Los estudiantes lo ven en la tarea." }); await cargar();
  }
  async function descargar(a: Archivo) {
    const r = await supabase!.storage.from("material").createSignedUrl(a.archivo, 60, { download: a.nombre ?? true });
    if (r.error || !r.data?.signedUrl) return setMsg({ t: "error", x: "No se pudo abrir el archivo. Probá de nuevo." });
    window.open(r.data.signedUrl, "_blank", "noopener,noreferrer");
  }
  async function quitar(a: Archivo) {
    if (!confirm(`¿Quitar "${a.nombre ?? "archivo"}" de la tarea? Los estudiantes dejan de verlo.`)) return;
    const r = await supabase!.from("tarea_archivos").delete().eq("id", a.id).select();
    setMsg(r.error ? { t: "error", x: "No se pudo quitar el archivo." } : { t: "ok", x: "Archivo quitado de la tarea." }); await cargar();
  }

  return (
    <Marco titulo={`Material · ${tarea.titulo}`}>
      <p className="suave">{materia.nombre} · {materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      {lista.length === 0 ? <p className="suave">Esta tarea todavía no tiene material.</p> : lista.map((a) => (
        <div className="fila" key={a.id}>
          <span>{a.nombre ?? "archivo"}</span>
          <span><button className="btn chico sec" onClick={() => descargar(a)} aria-label={`Descargar ${a.nombre ?? "archivo"}`}>Descargar</button>
            <button className="btn chico sec" onClick={() => quitar(a)} aria-label={`Quitar ${a.nombre ?? "archivo"}`}>Quitar</button></span>
        </div>
      ))}
      <h2>Agregar material</h2>
      <input type="file" multiple accept={EXTENSIONES.map((e) => "." + e).join(",")} aria-label="Elegir archivos de material"
        onChange={(e) => setElegidos(Array.from(e.target.files ?? []))} />
      {elegidos.map((f, i) => <div key={i}>{f.name} <small className="suave">({tamano(f.size)})</small></div>)}
      <small className="suave">Hasta {MAX_ARCHIVOS} archivos por tarea, de hasta 10 MB: {EXTENSIONES.map((e) => "." + e).join(", ")}. No subas datos personales de estudiantes.</small>
      <button className="btn" disabled={ocupado || elegidos.length === 0} onClick={subir}>{ocupado ? "Subiendo…" : "Subir material"}</button>
    </Marco>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CATEGORIAS, MAX_DESC_RECURSO, MAX_TITULO_RECURSO, MAX_URL, errorRecurso } from "../lib/recorrido";
import { supabase } from "../lib/supabase";
import type { MateriaAbierta } from "./DocenteTareas";
import { Aviso, Marco } from "./Marco";
import { ListaRecursos, type Recurso } from "./Recursos";

export function DocenteRecursos({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const [lista, setLista] = useState<Recurso[]>([]);
  const [categoria, setCategoria] = useState("material_docente");
  const [titulo, setTitulo] = useState(""); const [desc, setDesc] = useState(""); const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await supabase!.from("recursos").select("id,materia_id,categoria,titulo,descripcion,url").eq("materia_id", materia.id).order("creado_en");
    if (r.error) return setMsg({ t: "error", x: "No se pudieron cargar los recursos." });
    setLista((r.data ?? []) as Recurso[]);
  }, [materia.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const err = errorRecurso(titulo, desc, url);
    if (err) return setMsg({ t: "error", x: err });
    setOcupado(true);
    const r = await supabase!.from("recursos").insert({ materia_id: materia.id, categoria, titulo: titulo.trim(), descripcion: desc.trim(), url: url.trim() || null });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: r.error.message.includes("100 recursos") ? "Hasta 100 recursos por materia." : "No se pudo guardar el recurso." });
    setTitulo(""); setDesc(""); setUrl(""); setMsg({ t: "ok", x: "Recurso guardado. Los estudiantes ya lo ven." }); await cargar();
  }
  async function borrar(r: Recurso) {
    if (!confirm(`¿Borrar el recurso "${r.titulo}"?`)) return;
    const x = await supabase!.from("recursos").delete().eq("id", r.id).select();
    setMsg(x.error ? { t: "error", x: "No se pudo borrar el recurso." } : { t: "ok", x: "Recurso borrado." }); await cargar();
  }

  return (
    <Marco titulo={`Recursos · ${materia.nombre}`}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <form className="curso" onSubmit={agregar}>
        <select className="entrada" value={categoria} aria-label="Categoría del recurso" onChange={(e) => setCategoria(e.target.value)}>
          {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <input className="entrada" value={titulo} maxLength={MAX_TITULO_RECURSO} placeholder="Título" aria-label="Título del recurso" onChange={(e) => setTitulo(e.target.value)} />
        <textarea className="entrada" rows={2} value={desc} maxLength={MAX_DESC_RECURSO + 20} placeholder="Descripción (opcional)" aria-label="Descripción del recurso" onChange={(e) => setDesc(e.target.value)} />
        <input className="entrada" value={url} maxLength={MAX_URL + 20} placeholder="Enlace (opcional, empieza con https://)" aria-label="Enlace del recurso" onChange={(e) => setUrl(e.target.value)} />
        <button className="btn" disabled={ocupado}>{ocupado ? "Guardando…" : "Agregar recurso"}</button>
      </form>
      <ListaRecursos recursos={lista} />
      {lista.length ? (
        <>
          <h3>Borrar</h3>
          {lista.map((r) => <div className="fila" key={r.id}><span>{r.titulo}</span><button className="btn chico sec" onClick={() => borrar(r)} aria-label={`Borrar el recurso ${r.titulo}`}>Borrar</button></div>)}
        </>
      ) : null}
    </Marco>
  );
}

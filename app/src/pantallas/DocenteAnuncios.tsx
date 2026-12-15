import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_ANUNCIO, MAX_TITULO, errorAnuncio, ordenarAnuncios } from "../lib/avisos";
import { fechaHora } from "../lib/formato";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Anuncio = { id: string; titulo: string; texto: string; fijado: boolean; creado_en: string; materia_id: string | null };
export type CursoAnuncios = { id: string; nombre: string; materias: { id: string; nombre: string }[] };
const CONOCIDOS = ["Sin permiso"];

export function DocenteAnuncios({ curso, onVolver }: { curso: CursoAnuncios; onVolver(): void }) {
  const [lista, setLista] = useState<Anuncio[]>([]);
  const [titulo, setTitulo] = useState(""); const [texto, setTexto] = useState(""); const [destino, setDestino] = useState(""); const [fijar, setFijar] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await supabase!.from("anuncios").select("id,titulo,texto,fijado,creado_en,materia_id").eq("curso_id", curso.id).order("creado_en", { ascending: false });
    if (r.error) return setMsg({ t: "error", x: "No se pudieron cargar los anuncios." });
    setLista(ordenarAnuncios((r.data ?? []) as Anuncio[]));
  }, [curso.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function publicar(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const err = errorAnuncio(titulo, texto);
    if (err) return setMsg({ t: "error", x: err });
    setOcupado(true);
    const r = await supabase!.rpc("publicar_anuncio", { p_curso: curso.id, p_materia: destino || null, p_titulo: titulo.trim(), p_texto: texto.trim(), p_fijar: fijar });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: CONOCIDOS.find((c) => r.error!.message.includes(c)) ? "No tenés permiso para publicar ahí. Los anuncios de todo el curso son del docente dueño del curso." : "No se pudo publicar el anuncio." });
    setTitulo(""); setTexto(""); setFijar(false);
    setMsg({ t: "ok", x: "Anuncio publicado. Les llega un aviso a los estudiantes aprobados." });
    await cargar();
  }
  async function borrar(a: Anuncio) {
    if (!confirm(`¿Borrar el anuncio "${a.titulo}"? No se puede deshacer.`)) return;
    const r = await supabase!.rpc("borrar_anuncio", { p_anuncio: a.id });
    if (r.error) return setMsg({ t: "error", x: "No se pudo borrar el anuncio." });
    setMsg({ t: "ok", x: "Anuncio borrado." });
    await cargar();
  }
  const nombreMateria = (id: string | null) => (id ? curso.materias.find((m) => m.id === id)?.nombre ?? "Materia" : "Todo el curso");

  return (
    <Marco titulo={`Anuncios · ${curso.nombre}`}>
      <button className="btn chico sec" onClick={onVolver}>← Volver al panel</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <form className="curso" onSubmit={publicar}>
        <select className="entrada" value={destino} aria-label="Para quién es el anuncio" onChange={(e) => setDestino(e.target.value)}>
          <option value="">Todo el curso</option>
          {curso.materias.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
        <input className="entrada" value={titulo} maxLength={MAX_TITULO} placeholder="Título" aria-label="Título del anuncio" onChange={(e) => setTitulo(e.target.value)} />
        <textarea className="entrada" value={texto} maxLength={MAX_ANUNCIO + 50} rows={3} placeholder="Texto (hasta 300 caracteres)" aria-label="Texto del anuncio" onChange={(e) => setTexto(e.target.value)} />
        <small className="suave">{texto.trim().length} / {MAX_ANUNCIO}</small>
        <label className="fila"><input type="checkbox" checked={fijar} onChange={(e) => setFijar(e.target.checked)} aria-label="Fijar arriba" /><span>Fijar arriba</span></label>
        <button className="btn" disabled={ocupado}>{ocupado ? "Publicando…" : "Publicar anuncio"}</button>
      </form>
      {lista.length === 0 ? <p className="suave">Todavía no hay anuncios en este curso.</p> : lista.map((a) => (
        <article className="curso" key={a.id}>
          <b>{a.fijado ? "📌 " : ""}{a.titulo}</b> <small className="suave">· {nombreMateria(a.materia_id)} · {fechaHora(a.creado_en)}</small>
          <p className="consigna">{a.texto}</p>
          <button className="btn chico sec" onClick={() => borrar(a)} aria-label={`Borrar el anuncio ${a.titulo}`}>Borrar</button>
        </article>
      ))}
    </Marco>
  );
}

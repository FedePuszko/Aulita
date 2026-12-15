import { useCallback, useEffect, useState } from "react";
import { MAX_COMENTARIO, errorComentario, fechaHora } from "../lib/formato";
import { supabase } from "../lib/supabase";
import { Aviso } from "./Marco";

type Comentario = { id: string; de: "profe" | "estudiante"; texto: string; creado_en: string };

// Hilo privado de una tarea entre un estudiante y el profe de la materia. Los textos se muestran siempre como texto.
// Del lado del estudiante no se pasa `estudianteId` (la base solo le muestra su propio hilo); el profe indica de qué estudiante es.
export function Comentarios({ tareaId, estudianteId, esProfe, apodo }: { tareaId: string; estudianteId?: string; esProfe: boolean; apodo?: string }) {
  const [lista, setLista] = useState<Comentario[]>([]);
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "error"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cargado, setCargado] = useState(false);

  const cargar = useCallback(async () => {
    let q = supabase!.from("tarea_comentarios").select("id,de,texto,creado_en").eq("tarea_id", tareaId);
    if (estudianteId) q = q.eq("estudiante_id", estudianteId);
    const r = await q.order("creado_en");
    setCargado(true);
    if (r.error) return setMsg({ t: "error", x: "No se pudieron cargar los comentarios." });
    setLista((r.data ?? []) as Comentario[]);
  }, [tareaId, estudianteId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function enviar() {
    const problema = errorComentario(texto);
    if (problema) return setMsg({ t: "error", x: problema });
    setOcupado(true); setMsg(null);
    const r = await supabase!.rpc("comentar_tarea", { p_tarea: tareaId, p_texto: texto.trim(), p_estudiante: esProfe ? estudianteId ?? null : null });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: "No se pudo enviar el comentario. Probá de nuevo." });
    setTexto("");
    await cargar();
  }
  async function borrar(c: Comentario) {
    if (!confirm("¿Borrar este comentario? No se puede deshacer.")) return;
    const r = await supabase!.rpc("borrar_comentario", { p_comentario: c.id });
    if (r.error) return setMsg({ t: "error", x: "No se pudo borrar el comentario." });
    setMsg({ t: "ok", x: "Comentario borrado." });
    await cargar();
  }

  const nombre = (c: Comentario) => (c.de === "profe" ? (esProfe ? "Vos" : "Tu profe") : esProfe ? apodo ?? "El estudiante" : "Vos");
  return (
    <section aria-label="Comentarios privados">
      <h2>Comentarios privados</h2>
      <p className="suave">{esProfe ? `Solo los ven ${apodo ?? "el estudiante"} y los docentes de la materia.` : "Solo los ves vos y tu profe."}</p>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      {cargado && lista.length === 0 ? <p className="suave">Todavía no hay comentarios.</p> : null}
      {lista.map((c) => (
        <div className={`coment ${c.de}`} key={c.id}>
          <small className="suave"><b>{nombre(c)}</b> · {fechaHora(c.creado_en)}</small>
          <p className="consigna">{c.texto}</p>
          {esProfe ? <button className="btn chico sec" onClick={() => borrar(c)} aria-label={`Borrar el comentario de ${nombre(c)}`}>Borrar</button> : null}
        </div>
      ))}
      <label className="campo"><span>Escribir un comentario</span>
        <textarea className="entrada" rows={3} maxLength={MAX_COMENTARIO} value={texto} aria-label="Nuevo comentario" onChange={(e) => setTexto(e.target.value)} />
      </label>
      <button className="btn sec" disabled={ocupado} onClick={enviar}>{ocupado ? "Enviando…" : "Enviar comentario"}</button>
    </section>
  );
}

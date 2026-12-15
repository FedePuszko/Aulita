import { useCallback, useEffect, useState } from "react";
import { armarRespuestas, errorRespuestas, MAX_RESPUESTA, textoResultado, type PreguntaVista, type Resultado, type Respuestas } from "../lib/cuestionario";
import { rpcSeguro } from "../lib/gamificacion";
import { Aviso } from "./Marco";

// Lo que ve el estudiante de una tarea con cuestionario. Las respuestas correctas nunca llegan al navegador.
export function Cuestionario({ tareaId, puedeResponder, onEnviado }: { tareaId: string; puedeResponder: boolean; onEnviado(): void }) {
  const [ps, setPs] = useState<PreguntaVista[]>([]);
  const [r, setR] = useState<Respuestas>({});
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const x = await rpcSeguro<PreguntaVista[]>("cuestionario_ver", { p_tarea: tareaId });
    setCargando(false);
    if (x.error) return setMsg({ t: "error", x: "No se pudo cargar el cuestionario." });
    setPs(Array.isArray(x.data) ? x.data : []);
  }, [tareaId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function enviar() {
    setMsg(null);
    const err = errorRespuestas(ps, r);
    if (err) return setMsg({ t: "error", x: err });
    if (!confirm("¿Enviar tus respuestas? Después no se pueden cambiar.")) return;
    setOcupado(true);
    const x = await rpcSeguro<Resultado>("cuestionario_enviar", { p_tarea: tareaId, p_respuestas: armarRespuestas(ps, r) });
    setOcupado(false);
    if (x.error || !x.data) return setMsg({ t: "error", x: "No se pudo enviar. Probá de nuevo." });
    setMsg({ t: "ok", x: textoResultado(x.data) }); onEnviado();
  }

  if (cargando) return <p className="suave">Cargando cuestionario…</p>;
  return (
    <section aria-label="Cuestionario">
      <h2>Cuestionario</h2>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      {ps.length === 0 ? <p className="suave">Esta tarea todavía no tiene preguntas.</p> : ps.map((p) => (
        <fieldset className="curso" key={p.pregunta} disabled={!puedeResponder}>
          <legend><b>{p.orden}. {p.enunciado}</b></legend>
          {p.tipo === "multiple" ? p.opciones.map((o) => (
            <label className="check" key={o.id}><input type="radio" name={p.pregunta} checked={r[p.pregunta]?.opcion === o.id} aria-label={`Pregunta ${p.orden}: ${o.texto}`}
              onChange={() => setR({ ...r, [p.pregunta]: { opcion: o.id } })} /> {o.texto}</label>
          )) : (
            <textarea className="entrada" rows={3} maxLength={MAX_RESPUESTA + 100} aria-label={`Respuesta a la pregunta ${p.orden}`} value={r[p.pregunta]?.texto ?? ""}
              onChange={(e) => setR({ ...r, [p.pregunta]: { texto: e.target.value } })} />
          )}
        </fieldset>
      ))}
      {puedeResponder && ps.length > 0 ? <button className="btn" disabled={ocupado} onClick={enviar}>{ocupado ? "Enviando…" : "Enviar respuestas"}</button> : null}
    </section>
  );
}

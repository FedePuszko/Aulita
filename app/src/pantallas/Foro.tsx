import { useCallback, useEffect, useState, type FormEvent } from "react";
import { fechaHora } from "../lib/formato";
import { errorMensajeForo, MAX_FORO, type MensajeForo } from "../lib/foro";
import { rpcSeguro } from "../lib/gamificacion";
import { Avatar } from "./Avatar";
import { Aviso } from "./Marco";

// Foro de consultas por tarea: abierto al curso, solo texto, con apodos. El docente puede borrar y revisar avisos.
export function Foro({ tareaId, esProfe }: { tareaId: string; esProfe: boolean }) {
  const [lista, setLista] = useState<MensajeForo[]>([]);
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "error"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const r = await rpcSeguro<MensajeForo[]>("foro_listar", { p_tarea: tareaId });
    setCargando(false);
    if (r.error) return setMsg({ t: "error", x: "No se pudo cargar el foro." });
    setLista(Array.isArray(r.data) ? r.data.map((m) => ({ ...m, avisos: Number(m.avisos) })) : []);
  }, [tareaId]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function publicar(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const err = errorMensajeForo(texto);
    if (err) return setMsg({ t: "error", x: err });
    setOcupado(true);
    const r = await rpcSeguro("foro_publicar", { p_tarea: tareaId, p_texto: texto.trim() });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: "No se pudo publicar. Si escribiste mucho seguido, esperá unos minutos." });
    setTexto(""); await cargar();
  }
  async function borrar(m: MensajeForo) {
    if (!confirm(esProfe && !m.mio ? "¿Borrar este mensaje del foro? Queda registrado en la auditoría." : "¿Borrar tu mensaje?")) return;
    const r = await rpcSeguro("foro_borrar", { p_mensaje: m.id });
    setMsg(r.error ? { t: "error", x: "No se pudo borrar el mensaje." } : null); await cargar();
  }
  async function avisar(m: MensajeForo) {
    if (!confirm("¿Avisar a tu profe de este mensaje? Lo va a revisar.")) return;
    const r = await rpcSeguro("foro_avisar", { p_mensaje: m.id });
    setMsg(r.error ? { t: "error", x: "No se pudo avisar. Probá de nuevo más tarde." } : { t: "ok", x: "Listo, le avisamos a tu profe." });
  }
  async function resolver(m: MensajeForo) {
    const r = await rpcSeguro("foro_resolver", { p_mensaje: m.id });
    setMsg(r.error ? { t: "error", x: "No se pudo marcar como revisado." } : null); await cargar();
  }

  return (
    <section aria-label="Foro de consultas">
      <h2>Foro de consultas</h2>
      <p className="suave">Lo ve todo el curso, con apodos. No compartas enlaces, correos, teléfonos ni datos personales.</p>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : lista.length === 0 ? <p className="suave">Todavía no hay mensajes.</p> : lista.map((m) => (
        <div className={`coment ${m.es_profe ? "profe" : "estudiante"}`} key={m.id} aria-label={`Mensaje de ${m.autor}`}>
          <div className="fila"><span className="fila"><Avatar id={m.avatar} tam={24} /><b>{m.autor}</b></span><small className="suave">{fechaHora(m.creado_en)}</small></div>
          <p className="consigna">{m.texto}</p>
          <div className="fila">
            {esProfe && m.avisos > 0 ? <em className="chip a_corregir">{m.avisos} {m.avisos === 1 ? "aviso" : "avisos"}</em> : <span />}
            <span>
              {esProfe && m.avisos > 0 ? <button className="btn chico sec" onClick={() => resolver(m)} aria-label={`Marcar como revisado el mensaje de ${m.autor}`}>Revisado</button> : null}
              {!esProfe && !m.mio && !m.es_profe ? <button className="btn chico sec" onClick={() => avisar(m)} aria-label={`Avisar al profe del mensaje de ${m.autor}`}>Avisar al profe</button> : null}
              {m.mio || esProfe ? <button className="btn chico sec" onClick={() => borrar(m)} aria-label={`Borrar el mensaje de ${m.autor}`}>Borrar</button> : null}
            </span>
          </div>
        </div>
      ))}
      <form onSubmit={publicar}>
        <textarea className="entrada" rows={2} value={texto} maxLength={MAX_FORO + 50} placeholder="Escribí tu consulta" aria-label="Mensaje del foro" onChange={(e) => setTexto(e.target.value)} />
        <small className="suave">{texto.trim().length} / {MAX_FORO}</small>
        <button className="btn chico" disabled={ocupado}>{ocupado ? "Enviando…" : "Publicar"}</button>
      </form>
    </section>
  );
}

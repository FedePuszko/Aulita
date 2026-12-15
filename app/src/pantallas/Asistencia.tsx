import { useCallback, useEffect, useState } from "react";
import { ETIQUETA_ASISTENCIA, bimestreDe, errorAviso, fechaLarga, porcentajeTexto, rangoBimestre, resumenAsistencia, sumarDias, MAX_DIAS_AVISO, type EstadoAsistencia } from "../lib/calendario";
import { hoyLocal } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Materia = { id: string; nombre: string; color: string };
type Marca = { materia_id: string; fecha: string; estado: string };
type AvisoA = { materia_id: string; fecha: string; tipo: string };
const CONOCIDOS = ["Ese día no hay clase", "La fecha va desde hoy"];

export function Asistencia({ onVolver }: { onVolver(): void }) {
  const hoy = hoyLocal();
  const anio = Number(hoy.slice(0, 4));
  const [bim, setBim] = useState<number>(bimestreDe(hoy));
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [avisos, setAvisos] = useState<AvisoA[]>([]);
  const [promedios, setPromedios] = useState<Record<string, number | null>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "error"; x: string } | null>(null);
  const [materia, setMateria] = useState(""); const [fecha, setFecha] = useState(hoy); const [tipo, setTipo] = useState("falta");
  const [confirmar, setConfirmar] = useState(false); const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const [m, a, v] = await Promise.all([
      supabase!.from("materias").select("id,nombre,color").order("nombre"),
      supabase!.from("asistencias").select("materia_id,fecha,estado").order("fecha", { ascending: false }),
      supabase!.from("avisos_asistencia").select("materia_id,fecha,tipo").order("fecha"),
    ]);
    setCargando(false);
    if (m.error || a.error || v.error) return setError(true);
    const ms = (m.data ?? []) as Materia[];
    setMaterias(ms); setMarcas((a.data ?? []) as Marca[]); setAvisos((v.data ?? []) as AvisoA[]);
    setMateria((x) => x || ms[0]?.id || "");
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const { desde, hasta } = rangoBimestre(bim, anio);
  useEffect(() => {
    if (materias.length === 0) return;
    void (async () => {
      const r: Record<string, number | null> = {};
      for (const m of materias) {
        const x = await supabase!.rpc("promedio_asistencia_curso", { p_materia: m.id, p_desde: desde, p_hasta: hasta });
        r[m.id] = x.error || x.data === null ? null : Number(x.data);
      }
      setPromedios(r);
    })();
  }, [materias, desde, hasta]);

  const nombre = (id: string) => materias.find((m) => m.id === id)?.nombre ?? "Materia";
  const error1 = errorAviso(fecha, hoy, tipo);
  function pedir() { setMsg(null); if (!materia) return setMsg({ t: "error", x: "Elegí una materia." }); if (error1) return setMsg({ t: "error", x: error1 }); setConfirmar(true); }
  async function dar() {
    setOcupado(true);
    const r = await supabase!.rpc("avisar_asistencia", { p_materia: materia, p_fecha: fecha, p_tipo: tipo });
    setOcupado(false); setConfirmar(false);
    if (r.error) return setMsg({ t: "error", x: CONOCIDOS.find((c) => r.error!.message.includes(c)) ? (r.error.message.includes("no hay clase") ? "Ese día no hay clase." : `La fecha va desde hoy hasta ${MAX_DIAS_AVISO} días adelante.`) : "No se pudo dar el aviso. Probá de nuevo." });
    setMsg({ t: "ok", x: "Aviso enviado. Tu profe lo ve en la asistencia." });
    await cargar();
  }
  async function cancelar(a: AvisoA) {
    const r = await supabase!.rpc("cancelar_aviso_asistencia", { p_materia: a.materia_id, p_fecha: a.fecha });
    setMsg(r.error ? { t: "error", x: "No se pudo cancelar el aviso." } : { t: "ok", x: "Aviso cancelado." });
    await cargar();
  }
  const proximos = avisos.filter((a) => a.fecha >= hoy);

  return (
    <Marco titulo="Asistencia">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudo cargar la asistencia. Probá de nuevo en un rato.</Aviso> : null}
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <div className="filtros" role="tablist" aria-label="Bimestre">
        {[1, 2, 3, 4].map((n) => <button key={n} role="tab" aria-selected={bim === n} className={`filtro${bim === n ? " on" : ""}`} onClick={() => setBim(n)}>{n}.º</button>)}
      </div>
      {cargando ? <p className="suave">Cargando…</p> : materias.length === 0 ? <p className="suave">Todavía no hay materias en tu curso.</p> : materias.map((m) => {
        const r = resumenAsistencia(marcas.filter((x) => x.materia_id === m.id && x.fecha >= desde && x.fecha <= hasta));
        return (
          <div className="curso" key={m.id}>
            <div className="fila"><span className={`mat etq ${m.color}`}>{m.nombre}</span><b aria-label={`Asistencia en ${m.nombre}`}>{porcentajeTexto(r.porcentaje)}</b></div>
            <p aria-label={`Detalle de ${m.nombre}`}>Presente {r.P} · Tarde {r.T} · Ausente {r.A} · Justificada {r.J}</p>
            <small className="suave" aria-label={`Promedio del curso en ${m.nombre}`}>Promedio del curso: {porcentajeTexto(promedios[m.id] ?? null)}</small>
          </div>
        );
      })}
      <small className="suave">Presente y tarde cuentan como asistencia; las justificadas no entran en la cuenta. El promedio del curso aparece cuando hay datos de al menos 3 estudiantes.</small>

      <h2>Dar aviso</h2>
      {confirmar ? (
        <div className="curso">
          <p>¿Confirmás que {tipo === "tarde" ? "llegás tarde" : "faltás"} a <b>{nombre(materia)}</b> el {fechaLarga(fecha)}?</p>
          <button className="btn" disabled={ocupado} onClick={dar}>{ocupado ? "Enviando…" : "Confirmar aviso"}</button>
          <button className="btn sec" onClick={() => setConfirmar(false)}>Volver</button>
        </div>
      ) : (
        <div className="curso">
          <select className="entrada" value={materia} aria-label="Materia del aviso" onChange={(e) => setMateria(e.target.value)}>
            {materias.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
          <input className="entrada" type="date" value={fecha} min={hoy} max={sumarDias(hoy, MAX_DIAS_AVISO)} aria-label="Día del aviso" onChange={(e) => setFecha(e.target.value)} />
          <label className="fila"><input type="radio" name="tipo" checked={tipo === "falta"} onChange={() => setTipo("falta")} aria-label="Voy a faltar" /><span>Voy a faltar</span></label>
          <label className="fila"><input type="radio" name="tipo" checked={tipo === "tarde"} onChange={() => setTipo("tarde")} aria-label="Voy a llegar tarde" /><span>Voy a llegar tarde</span></label>
          <button className="btn" onClick={pedir}>Dar aviso</button>
        </div>
      )}
      {proximos.length ? <h3>Tus avisos</h3> : null}
      {proximos.map((a) => (
        <div className="fila" key={`${a.materia_id}${a.fecha}`}>
          <span>{a.tipo === "tarde" ? "Llegás tarde" : "Faltás"} · {nombre(a.materia_id)} · {fechaLarga(a.fecha)}</span>
          <button className="btn chico sec" onClick={() => cancelar(a)} aria-label={`Cancelar el aviso de ${nombre(a.materia_id)} del ${a.fecha}`}>Cancelar</button>
        </div>
      ))}
      <h3>Últimas marcas</h3>
      {marcas.length === 0 ? <p className="suave">Todavía no tenés marcas de asistencia.</p> : marcas.slice(0, 10).map((x) => (
        <div key={`${x.materia_id}${x.fecha}`}>{fechaLarga(x.fecha)} · {nombre(x.materia_id)} · <b>{ETIQUETA_ASISTENCIA[x.estado as EstadoAsistencia] ?? x.estado}</b></div>
      ))}
    </Marco>
  );
}

import { useCallback, useEffect, useState } from "react";
import { fechaCorta } from "../lib/calendario";
import { hoyLocal } from "../lib/entregas";
import { ETIQUETA_ESTADO, NIVELES_AUTOEVAL, avance, estadoUnidad, ordenarUnidades, puedeAutoevaluar, textoNivel, type Unidad } from "../lib/recorrido";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Materia = { id: string; nombre: string; color: string };
type Subtema = { id: string; unidad_id: string; orden: number; nombre: string };
type Auto = { unidad_id: string; nivel: number };
type Repaso = { subtema_id: string };

function Tarjeta({ u, materia, subtemas, auto, repasos, hoy, onGuardar }: {
  u: Unidad; materia: Materia; subtemas: Subtema[]; auto?: Auto; repasos: string[]; hoy: string; onGuardar(nivel: number, repasar: string[]): Promise<boolean>;
}) {
  const estado = estadoUnidad(u, hoy);
  const [nivel, setNivel] = useState<number>(auto?.nivel ?? 0);
  const [repasar, setRepasar] = useState<string[]>(repasos);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const abierta = estado === "terminada" || estado === "en_curso";
  async function guardar() {
    if (!nivel) return setError("Elegí cuánto lo entendiste.");
    setError(""); setOcupado(true); await onGuardar(nivel, repasar); setOcupado(false);
  }
  return (
    <article className={`curso unidad ${abierta ? `mat ${materia.color}` : "bloqueada"}`} aria-label={`Unidad ${u.nombre}`}>
      <div className="fila"><b>{abierta ? "" : "🔒 "}{u.nombre}</b><span className={`chip ${estado}`}>{ETIQUETA_ESTADO[estado]}</span></div>
      <small className="suave">{u.fecha_inicio ? fechaCorta(u.fecha_inicio) : "?"} al {u.fecha_fin ? fechaCorta(u.fecha_fin) : "?"}</small>
      {subtemas.length ? <ul>{subtemas.map((s) => <li key={s.id}>{s.nombre}{repasos.includes(s.id) ? " 🔁" : ""}</li>)}</ul> : <p className="suave">Todavía no hay subtemas.</p>}
      {puedeAutoevaluar(u, hoy) ? (
        <div className="auto">
          <b>¿Cuánto entendiste esta unidad?</b>{auto ? <small className="suave"> (tu respuesta: {textoNivel(auto.nivel)})</small> : null}
          <div className="fila" role="radiogroup" aria-label={`Autoevaluación de ${u.nombre}`}>
            {NIVELES_AUTOEVAL.map((n) => (
              <label key={n.nivel} className="fila"><input type="radio" name={`n-${u.id}`} checked={nivel === n.nivel} onChange={() => setNivel(n.nivel)} aria-label={`${n.nivel} - ${n.texto}`} /><span>{n.nivel} · {n.texto}</span></label>
            ))}
          </div>
          {subtemas.length ? (
            <>
              <p>¿Querés repasar algún subtema?</p>
              {subtemas.map((s) => (
                <label key={s.id} className="fila"><input type="checkbox" checked={repasar.includes(s.id)} aria-label={`Repasar ${s.nombre}`}
                  onChange={(e) => setRepasar(e.target.checked ? [...repasar, s.id] : repasar.filter((x) => x !== s.id))} /><span>{s.nombre}</span></label>
              ))}
            </>
          ) : null}
          {error ? <Aviso tipo="error">{error}</Aviso> : null}
          <button className="btn chico" disabled={ocupado} onClick={guardar} aria-label={`Guardar autoevaluación de ${u.nombre}`}>{ocupado ? "Guardando…" : auto ? "Actualizar" : "Guardar"}</button>
        </div>
      ) : null}
    </article>
  );
}

export function Recorrido({ onVolver }: { onVolver(): void }) {
  const hoy = hoyLocal();
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [sel, setSel] = useState("");
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [subtemas, setSubtemas] = useState<Subtema[]>([]);
  const [autos, setAutos] = useState<Auto[]>([]);
  const [repasos, setRepasos] = useState<Repaso[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "error"; x: string } | null>(null);

  const cargar = useCallback(async () => {
    const [m, u, s, a, r] = await Promise.all([
      supabase!.from("materias").select("id,nombre,color").order("nombre"),
      supabase!.from("unidades").select("id,materia_id,orden,nombre,fecha_inicio,fecha_fin"),
      supabase!.from("subtemas").select("id,unidad_id,orden,nombre").order("orden"),
      supabase!.from("autoevaluaciones").select("unidad_id,nivel"),
      supabase!.from("repasos").select("subtema_id"),
    ]);
    setCargando(false);
    if (m.error || u.error || s.error || a.error || r.error) return setError(true);
    const ms = (m.data ?? []) as Materia[];
    setMaterias(ms); setUnidades((u.data ?? []) as Unidad[]); setSubtemas((s.data ?? []) as Subtema[]);
    setAutos((a.data ?? []) as Auto[]); setRepasos((r.data ?? []) as Repaso[]);
    setSel((x) => x || ms[0]?.id || "");
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  async function guardar(u: Unidad, nivel: number, repasar: string[]) {
    setMsg(null);
    const r = await supabase!.rpc("autoevaluar", { p_unidad: u.id, p_nivel: nivel, p_repasar: repasar });
    if (r.error) { setMsg({ t: "error", x: r.error.message.includes("todavía no terminó") ? "Esa unidad todavía no terminó." : "No se pudo guardar tu autoevaluación. Probá de nuevo." }); return false; }
    setMsg({ t: "ok", x: "Autoevaluación guardada. Tu profe la puede ver." });
    await cargar(); return true;
  }

  const materia = materias.find((m) => m.id === sel);
  const lista = ordenarUnidades(unidades.filter((u) => u.materia_id === sel));
  const av = avance(lista, hoy);

  return (
    <Marco titulo="Recorrido">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudo cargar el recorrido. Probá de nuevo en un rato.</Aviso> : null}
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <div className="filtros" role="tablist" aria-label="Materia">
        {materias.map((m) => <button key={m.id} role="tab" aria-selected={sel === m.id} className={`filtro${sel === m.id ? " on" : ""}`} onClick={() => setSel(m.id)}>{m.nombre}</button>)}
      </div>
      {cargando ? <p className="suave">Cargando…</p> : !materia ? <p className="suave">Todavía no hay materias en tu curso.</p> : (
        <>
          <p role="status" aria-label="Avance del recorrido"><b>{av.terminadas} de {av.total}</b> unidades terminadas ({av.porcentaje} %)</p>
          <div className="barra"><i style={{ width: `${av.porcentaje}%` }} /></div>
          {lista.length === 0 ? <p className="suave">Tu profe todavía no cargó el recorrido de esta materia.</p> : lista.map((u) => (
            <Tarjeta key={u.id + (autos.find((a) => a.unidad_id === u.id)?.nivel ?? 0)} u={u} materia={materia} hoy={hoy}
              subtemas={subtemas.filter((s) => s.unidad_id === u.id)} auto={autos.find((a) => a.unidad_id === u.id)}
              repasos={repasos.map((r) => r.subtema_id).filter((id) => subtemas.some((s) => s.id === id && s.unidad_id === u.id))} onGuardar={(n, r) => guardar(u, n, r)} />
          ))}
          <p className="suave">En color están las unidades en curso o terminadas; en gris, las que todavía no empezaron. 🔁 marca los subtemas que elegiste repasar.</p>
        </>
      )}
    </Marco>
  );
}

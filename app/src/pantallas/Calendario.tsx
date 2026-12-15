import { useEffect, useState } from "react";
import { MESES, aIso, armarEventos, bimestreDe, deIso, eventosDe, eventosEntre, fechaCorta, fechaLarga, grillaMes, rangoBimestre, semanaDe, sumarDias, type Evento, type Iso } from "../lib/calendario";
import { hoyLocal } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Vista = "dia" | "semana" | "mes" | "bimestre";
const VISTAS: [Vista, string][] = [["dia", "Día"], ["semana", "Semana"], ["mes", "Mes"], ["bimestre", "Bimestre"]];
const ICONO: Record<string, string> = { tarea: "📝", sin_clase: "🚫", asistencia: "✅", aviso: "✋" };

function Lista({ eventos }: { eventos: Evento[] }) {
  if (eventos.length === 0) return <p className="suave">Sin eventos.</p>;
  return (
    <ul className="eventos">
      {eventos.map((e, i) => (
        <li key={i} className={`ev ${e.tipo}${e.color ? ` ${e.color}` : ""}`}>
          <span aria-hidden>{ICONO[e.tipo]}</span> <b>{e.titulo}</b>{e.detalle ? <span className="suave"> · {e.detalle}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export function Calendario({ onVolver }: { onVolver(): void }) {
  const hoy = hoyLocal();
  const [vista, setVista] = useState<Vista>("mes");
  const [ancla, setAncla] = useState<Iso>(hoy);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    void (async () => {
      const [m, t, s, a, v] = await Promise.all([
        supabase!.from("materias").select("id,nombre,color"),
        supabase!.from("tareas").select("titulo,fecha_limite,materia_id"),
        supabase!.from("dias_sin_clase").select("fecha,motivo"),
        supabase!.from("asistencias").select("materia_id,fecha,estado"),
        supabase!.from("avisos_asistencia").select("materia_id,fecha,tipo"),
      ]);
      setCargando(false);
      if (m.error || t.error || s.error || a.error || v.error) return setError(true);
      setEventos(armarEventos({
        materias: (m.data ?? []) as never, tareas: (t.data ?? []) as never, sinClase: (s.data ?? []) as never,
        asistencias: (a.data ?? []) as never, avisos: (v.data ?? []) as never,
      }));
    })();
  }, []);

  const d = deIso(ancla);
  const bim = bimestreDe(ancla);
  const rango = rangoBimestre(bim, d.getFullYear());
  function mover(sentido: 1 | -1) {
    if (vista === "dia") setAncla(sumarDias(ancla, sentido));
    else if (vista === "semana") setAncla(sumarDias(ancla, 7 * sentido));
    else if (vista === "mes") setAncla(aIso(new Date(d.getFullYear(), d.getMonth() + sentido, 1, 12)));
    else setAncla(sentido === 1 ? sumarDias(rango.hasta, 1) : sumarDias(rango.desde, -1));
  }
  const titulo = vista === "dia" ? fechaLarga(ancla) : vista === "semana" ? `Semana del ${fechaCorta(semanaDe(ancla)[0])} al ${fechaCorta(semanaDe(ancla)[6])}`
    : vista === "mes" ? `${MESES[d.getMonth()]} de ${d.getFullYear()}` : `${bim}.º bimestre de ${d.getFullYear()}`;

  return (
    <Marco titulo="Calendario">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudo cargar el calendario. Probá de nuevo en un rato.</Aviso> : null}
      <div className="filtros" role="tablist" aria-label="Vista del calendario">
        {VISTAS.map(([v, nombre]) => (
          <button key={v} role="tab" aria-selected={vista === v} className={`filtro${vista === v ? " on" : ""}`} onClick={() => setVista(v)}>{nombre}</button>
        ))}
      </div>
      <div className="fila">
        <button className="btn chico sec" aria-label="Anterior" onClick={() => mover(-1)}>‹</button>
        <b role="status" aria-label="Período mostrado">{titulo}</b>
        <button className="btn chico sec" aria-label="Siguiente" onClick={() => mover(1)}>›</button>
        <button className="btn chico" onClick={() => setAncla(hoy)}>Hoy</button>
      </div>
      {cargando ? <p className="suave">Cargando…</p> : vista === "dia" ? <Lista eventos={eventosDe(eventos, ancla)} />
        : vista === "semana" ? semanaDe(ancla).map((f) => (
          <div key={f} className="curso"><b>{fechaLarga(f)}{f === hoy ? " · hoy" : ""}</b><Lista eventos={eventosDe(eventos, f)} /></div>
        ))
        : vista === "mes" ? (
          <table className="mes" aria-label="Mes">
            <thead><tr>{["L", "M", "M", "J", "V", "S", "D"].map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
            <tbody>
              {grillaMes(d.getFullYear(), d.getMonth()).map((sem, i) => (
                <tr key={i}>{sem.map((f, j) => {
                  if (!f) return <td key={j} />;
                  const ev = eventosDe(eventos, f);
                  const sinClase = ev.some((e) => e.tipo === "sin_clase");
                  return (
                    <td key={j}>
                      <button className={`dia${f === hoy ? " hoy" : ""}${sinClase ? " sin_clase" : ""}`} aria-label={`${fechaLarga(f)}${ev.length ? `, ${ev.length} evento${ev.length > 1 ? "s" : ""}` : ""}`}
                        onClick={() => { setAncla(f); setVista("dia"); }}>
                        {Number(f.slice(8))}{ev.length ? <small className="punto">{ev.length}</small> : null}
                      </button>
                    </td>
                  );
                })}</tr>
              ))}
            </tbody>
          </table>
        ) : (() => {
          const lista = eventosEntre(eventos, rango.desde, rango.hasta);
          const dias = [...new Set(lista.map((e) => e.fecha))];
          return dias.length === 0 ? <p className="suave">Sin eventos en este bimestre.</p> : dias.map((f) => (
            <div key={f} className="curso"><b>{fechaLarga(f)}</b><Lista eventos={eventosDe(lista, f)} /></div>
          ));
        })()}
      <p className="suave">Acá ves las fechas de entrega de tus tareas, los días sin clase, tu asistencia y tus avisos.</p>
    </Marco>
  );
}

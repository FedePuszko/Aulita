import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_MOTIVO, esIso, fechaLarga } from "../lib/calendario";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Dia = { fecha: string; motivo: string };

export function DocenteDiasSinClase({ curso, onVolver }: { curso: { id: string; nombre: string }; onVolver(): void }) {
  const [dias, setDias] = useState<Dia[]>([]);
  const [fecha, setFecha] = useState(""); const [motivo, setMotivo] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    const r = await supabase!.from("dias_sin_clase").select("fecha,motivo").eq("curso_id", curso.id).order("fecha");
    if (r.error) return setMsg({ t: "error", x: "No se pudieron cargar los días sin clase." });
    setDias((r.data ?? []) as Dia[]);
  }, [curso.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    if (!esIso(fecha)) return setMsg({ t: "error", x: "Elegí un día." });
    if (!motivo.trim()) return setMsg({ t: "error", x: "Escribí el motivo." });
    if (motivo.trim().length > MAX_MOTIVO) return setMsg({ t: "error", x: `El motivo es muy largo (máximo ${MAX_MOTIVO} caracteres).` });
    setOcupado(true);
    const r = await supabase!.rpc("marcar_dia_sin_clase", { p_curso: curso.id, p_fecha: fecha, p_motivo: motivo.trim() });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: r.error.message.includes("Sin permiso") ? "Solo el docente dueño del curso marca días sin clase." : "No se pudo guardar el día sin clase." });
    setFecha(""); setMotivo(""); setMsg({ t: "ok", x: "Día sin clase guardado. Aparece en el calendario de los estudiantes." });
    await cargar();
  }
  async function quitar(d: Dia) {
    if (!confirm(`¿Quitar el día sin clase del ${fechaLarga(d.fecha)}?`)) return;
    const r = await supabase!.rpc("quitar_dia_sin_clase", { p_curso: curso.id, p_fecha: d.fecha });
    setMsg(r.error ? { t: "error", x: "No se pudo quitar el día sin clase." } : { t: "ok", x: "Día sin clase quitado." });
    await cargar();
  }

  return (
    <Marco titulo={`Días sin clase · ${curso.nombre}`}>
      <button className="btn chico sec" onClick={onVolver}>← Volver al panel</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p className="suave">Feriados, paros o cualquier día sin clase. No cortan la racha ni se pueden marcar como asistencia.</p>
      <form className="curso" onSubmit={agregar}>
        <input className="entrada" type="date" value={fecha} aria-label="Día sin clase" onChange={(e) => setFecha(e.target.value)} />
        <input className="entrada" value={motivo} maxLength={MAX_MOTIVO} placeholder="Motivo (feriado, paro, etc.)" aria-label="Motivo del día sin clase" onChange={(e) => setMotivo(e.target.value)} />
        <button className="btn" disabled={ocupado}>{ocupado ? "Guardando…" : "Agregar día sin clase"}</button>
      </form>
      {dias.length === 0 ? <p className="suave">Todavía no hay días sin clase cargados.</p> : dias.map((d) => (
        <div className="fila" key={d.fecha}>
          <span><b>{fechaLarga(d.fecha)}</b> · {d.motivo}</span>
          <button className="btn chico sec" onClick={() => quitar(d)} aria-label={`Quitar el día sin clase del ${d.fecha}`}>Quitar</button>
        </div>
      ))}
    </Marco>
  );
}

import { useCallback, useEffect, useState } from "react";
import { leerNota } from "../lib/correccion";
import { notaTexto } from "../lib/formato";
import { BIMESTRES, notaFinal, porBimestre, type NotaBimestre } from "../lib/notas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";
import type { MateriaAbierta } from "./DocenteTareas";

type Alumno = { id: string; apodo: string; estado: string };
const CONOCIDOS = ["Ese estudiante no es de esta materia", "La nota va de 1 a 10", "Bimestre inválido", "Sin permiso"];
const mensaje = (e: { message: string }) => CONOCIDOS.find((c) => e.message.includes(c)) ?? "No se pudo guardar la nota.";

// Planilla de notas de una materia: se ven los promedios automáticos y se puede poner una nota a mano.
// Dejar una nota a mano vacía vuelve al cálculo automático.
export function DocenteNotas({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const [alumnos, setAlumnos] = useState<Alumno[]>([]);
  const [notas, setNotas] = useState<NotaBimestre[]>([]);
  const [edicion, setEdicion] = useState<Record<string, string>>({}); // "estudiante:bimestre" -> texto escrito
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const m = await supabase!.from("materias").select("curso_id").eq("id", materia.id).maybeSingle();
    const curso = (m.data as { curso_id: string } | null)?.curso_id;
    if (m.error || !curso) { setCargando(false); return setMsg({ t: "error", x: "No se pudieron cargar las notas." }); }
    const [a, n] = await Promise.all([
      supabase!.from("estudiantes").select("id,apodo,estado").eq("curso_id", curso).order("apodo"),
      supabase!.from("notas_bimestre").select("estudiante_id,materia_id,bimestre,nota,manual").eq("materia_id", materia.id),
    ]);
    setCargando(false);
    if (a.error || n.error) return setMsg({ t: "error", x: "No se pudieron cargar las notas." });
    setAlumnos(((a.data ?? []) as Alumno[]).filter((x) => x.estado === "aprobado"));
    setNotas(((n.data ?? []) as NotaBimestre[]).map((x) => ({ ...x, nota: Number(x.nota) })));
    setEdicion({});
  }, [materia.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const clave = (u: string, b: number) => `${u}:${b}`;
  const actual = (u: string, b: number) => porBimestre(notas, materia.id, u)[b];
  const valorCelda = (u: string, b: number) => edicion[clave(u, b)] ?? (actual(u, b) ? notaTexto(actual(u, b).nota) : "");

  async function guardarFila(a: Alumno) {
    // Solo viajan las celdas que cambiaron.
    const cambios: { b: number; nota: number | null }[] = [];
    for (const b of BIMESTRES) {
      const k = clave(a.id, b);
      if (!(k in edicion)) continue;
      const texto = edicion[k].trim();
      const previa = actual(a.id, b);
      if (texto === "") { if (previa?.manual) cambios.push({ b, nota: null }); continue; } // vacío: vuelve a lo automático
      const n = leerNota(texto);
      if (n === null) return setMsg({ t: "error", x: `La nota de ${a.apodo} (${b}.º bimestre) va de 1 a 10, con un decimal como máximo.` });
      if (!previa || previa.nota !== n || !previa.manual) cambios.push({ b, nota: n });
    }
    if (cambios.length === 0) return setMsg({ t: "info", x: `No hay cambios para guardar en ${a.apodo}.` });
    setOcupado(a.id); setMsg(null);
    for (const c of cambios) {
      const r = await supabase!.rpc("poner_nota_bimestre", { p_estudiante: a.id, p_materia: materia.id, p_bimestre: c.b, p_nota: c.nota });
      if (r.error) { setOcupado(null); await cargar(); return setMsg({ t: "error", x: mensaje(r.error) }); }
    }
    setOcupado(null);
    await cargar();
    setMsg({ t: "ok", x: `Notas de ${a.apodo} guardadas.` });
  }

  return (
    <Marco titulo={`Notas · ${materia.nombre}`}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver a las tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p className="suave">Cada nota de bimestre es el promedio de las tareas con nota completas. Si escribís una nota, queda fija (✎) y no se recalcula; si la dejás vacía, vuelve a ser automática.</p>
      {cargando ? <p className="suave">Cargando…</p> : alumnos.length === 0 ? <p className="suave">Todavía no hay estudiantes aprobados en este curso.</p> : alumnos.map((a) => {
        const nb = porBimestre(notas, materia.id, a.id);
        const final = notaFinal(BIMESTRES.map((b) => nb[b]?.nota));
        return (
          <div className="curso" key={a.id}>
            <div className="fila"><b>{a.apodo}</b><span aria-label={`Nota final de ${a.apodo}`}>Final: <b>{notaTexto(final)}</b></span></div>
            <div className="bims">
              {BIMESTRES.map((b) => (
                <label className="bim" key={b}>
                  <small className="suave">{b}.º{nb[b]?.manual ? " ✎" : nb[b] ? " auto" : ""}</small>
                  <input className="entrada corta" inputMode="decimal" maxLength={4} style={{ width: 64 }} value={valorCelda(a.id, b)}
                    aria-label={`Nota de ${a.apodo}, ${b}.º bimestre`} onChange={(e) => setEdicion({ ...edicion, [clave(a.id, b)]: e.target.value })} />
                </label>
              ))}
            </div>
            <button className="btn chico" disabled={ocupado === a.id} onClick={() => guardarFila(a)} aria-label={`Guardar las notas de ${a.apodo}`}>
              {ocupado === a.id ? "Guardando…" : "Guardar"}
            </button>
          </div>
        );
      })}
    </Marco>
  );
}

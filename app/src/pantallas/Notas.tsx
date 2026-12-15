import { useEffect, useState } from "react";
import { notaTexto } from "../lib/formato";
import { BIMESTRES, notaFinal, porBimestre, promedioGeneral, type NotaBimestre } from "../lib/notas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Materia = { id: string; nombre: string; color: string };

export function Notas({ onVolver }: { onVolver(): void }) {
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [notas, setNotas] = useState<NotaBimestre[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    void (async () => {
      const [m, n] = await Promise.all([
        supabase!.from("materias").select("id,nombre,color").order("nombre"),
        supabase!.from("notas_bimestre").select("materia_id,bimestre,nota,manual"),
      ]);
      setCargando(false);
      if (m.error || n.error) return setError(true);
      setMaterias((m.data ?? []) as Materia[]);
      setNotas(((n.data ?? []) as NotaBimestre[]).map((x) => ({ ...x, nota: Number(x.nota) })));
    })();
  }, []);

  const finales = materias.map((m) => notaFinal(BIMESTRES.map((b) => porBimestre(notas, m.id)[b]?.nota)));
  const general = promedioGeneral(finales);
  const hayManual = notas.some((n) => n.manual);

  return (
    <Marco titulo="Mis notas">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudieron cargar las notas. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : materias.length === 0 ? <p className="suave">Todavía no hay materias en tu curso.</p> : (
        <>
          <p role="status"><b>Promedio general:</b> {notaTexto(general)}</p>
          {materias.map((m, i) => {
            const nb = porBimestre(notas, m.id);
            return (
              <div className="curso" key={m.id}>
                <div className="fila"><span className={`mat etq ${m.color}`}>{m.nombre}</span><b aria-label={`Nota final de ${m.nombre}`}>Final: {notaTexto(finales[i])}</b></div>
                <div className="bims">
                  {BIMESTRES.map((b) => (
                    <span className="bim" key={b} aria-label={`${b}.º bimestre de ${m.nombre}`}>
                      <small className="suave">{b}.º</small><b>{notaTexto(nb[b]?.nota)}{nb[b]?.manual ? " ✎" : ""}</b>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
          <p className="suave">La nota de cada bimestre es el promedio de tus tareas con nota completas. La final es el promedio de los bimestres con nota.{hayManual ? " ✎ = nota puesta por tu profe." : ""}</p>
        </>
      )}
    </Marco>
  );
}

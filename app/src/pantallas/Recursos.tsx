import { useEffect, useState } from "react";
import { agruparRecursos, esUrlSegura } from "../lib/recorrido";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Materia = { id: string; nombre: string };
export type Recurso = { id: string; materia_id: string; categoria: string; titulo: string; descripcion: string; url: string | null };

export function ListaRecursos({ recursos }: { recursos: Recurso[] }) {
  const grupos = agruparRecursos(recursos);
  if (grupos.length === 0) return <p className="suave">Todavía no hay recursos en esta materia.</p>;
  return (
    <>
      {grupos.map((g) => (
        <section key={g.id} aria-label={g.nombre}>
          <h3>{g.nombre}</h3>
          {g.items.map((r) => (
            <div className="curso" key={r.id}>
              <b>{esUrlSegura(r.url) ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.titulo}</a> : r.titulo}</b>
              {r.descripcion ? <p className="consigna">{r.descripcion}</p> : null}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

export function Recursos({ onVolver }: { onVolver(): void }) {
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [sel, setSel] = useState("");
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    void (async () => {
      const [m, r] = await Promise.all([supabase!.from("materias").select("id,nombre").order("nombre"), supabase!.from("recursos").select("id,materia_id,categoria,titulo,descripcion,url").order("creado_en")]);
      setCargando(false);
      if (m.error || r.error) return setError(true);
      const ms = (m.data ?? []) as Materia[];
      setMaterias(ms); setRecursos((r.data ?? []) as Recurso[]); setSel(ms[0]?.id ?? "");
    })();
  }, []);
  return (
    <Marco titulo="Recursos">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudieron cargar los recursos. Probá de nuevo en un rato.</Aviso> : null}
      <div className="filtros" role="tablist" aria-label="Materia">
        {materias.map((m) => <button key={m.id} role="tab" aria-selected={sel === m.id} className={`filtro${sel === m.id ? " on" : ""}`} onClick={() => setSel(m.id)}>{m.nombre}</button>)}
      </div>
      {cargando ? <p className="suave">Cargando…</p> : <ListaRecursos recursos={recursos.filter((r) => r.materia_id === sel)} />}
      <p className="suave">Los enlaces abren sitios de afuera de la app. Si algo te parece raro, avisale a tu profe.</p>
    </Marco>
  );
}

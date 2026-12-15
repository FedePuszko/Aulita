import { useEffect, useState } from "react";
import { CATEGORIAS_RANKING, rpcSeguro, textoValor, type FilaRanking } from "../lib/gamificacion";
import { Avatar } from "./Avatar";
import { Aviso, Marco } from "./Marco";

export function Ranking({ onVolver }: { onVolver(): void }) {
  const [cat, setCat] = useState<string>("asistencia");
  const [filas, setFilas] = useState<FilaRanking[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    setCargando(true); setError(false);
    void rpcSeguro<FilaRanking[]>("ranking_curso", { p_cat: cat }).then((r) => {
      setCargando(false);
      if (r.error) return setError(true);
      setFilas((r.data ?? []).map((x) => ({ ...x, valor: Number(x.valor) })));
    });
  }, [cat]);
  const info = CATEGORIAS_RANKING.find((c) => c.id === cat)!;
  const yo = filas.find((f) => f.soy_yo);
  return (
    <Marco titulo="Ranking">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      <div className="filtros" role="tablist" aria-label="Categoría">
        {CATEGORIAS_RANKING.map((c) => <button key={c.id} role="tab" aria-selected={cat === c.id} className={`filtro${cat === c.id ? " on" : ""}`} onClick={() => setCat(c.id)}>{c.nombre}</button>)}
      </div>
      <p className="suave">{info.ayuda}</p>
      {error ? <Aviso tipo="error">No se pudo cargar el ranking. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : filas.length === 0 ? <p className="suave">Todavía nadie tiene puntaje en esta categoría.</p> : (
        <ol className="rank" aria-label={`Ranking de ${info.nombre}`}>
          {filas.map((f) => (
            <li key={f.apodo} className={f.soy_yo ? "yo" : ""} aria-label={`Puesto ${f.posicion}: ${f.apodo}${f.soy_yo ? " (vos)" : ""}`}>
              <b className="pos">{f.posicion}</b><Avatar id={f.avatar} tam={32} /><span className="quien">{f.apodo}{f.soy_yo ? " (vos)" : ""}</span><span>{textoValor(cat, f.valor)}</span>
            </li>
          ))}
        </ol>
      )}
      {yo && yo.posicion > 10 ? <p className="suave">Estás en el puesto {yo.posicion}: todavía no entrás al top 10.</p> : null}
      <p className="suave">Solo se muestran apodos y avatares. Quien prefiere no aparecer solo ve su propia posición.</p>
    </Marco>
  );
}

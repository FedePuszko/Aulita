import { useEffect, useState } from "react";
import { fechaCorta } from "../lib/calendario";
import { iconoLogro, resumenLogros, rpcSeguro, type LogroVista } from "../lib/gamificacion";
import { Aviso, Marco } from "./Marco";

// Los logros bloqueados se ven en gris con candado, sin ícono ni título (la base ni siquiera los envía).
export function Logros({ onVolver }: { onVolver(): void }) {
  const [lista, setLista] = useState<LogroVista[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    void (async () => {
      const r = await rpcSeguro<LogroVista[]>("mis_logros");
      setCargando(false);
      if (r.error) return setError(true);
      setLista(r.data ?? []);
      await rpcSeguro("marcar_logros_vistos"); // al abrir la sección se apaga la marca de novedades
    })();
  }, []);
  const { ganados, total } = resumenLogros(lista);
  return (
    <Marco titulo="Logros">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudieron cargar los logros. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : <p role="status" aria-label="Logros ganados"><b>{ganados} de {total}</b> logros desbloqueados</p>}
      <div className="logros">
        {lista.map((l) => l.ganado ? (
          <article key={l.id} className="logro ganado" aria-label={`Logro ${l.nombre}`}>
            <span className="ico" aria-hidden>{iconoLogro(l.icono)}</span>
            <b>{l.nombre}</b><small>{l.descripcion}</small>
            <small className="suave">+{l.xp} XP{l.obtenido_en ? ` · ${fechaCorta(l.obtenido_en.slice(0, 10))}` : ""}</small>
          </article>
        ) : (
          <article key={l.id} className="logro bloqueado" aria-label="Logro bloqueado">
            <span className="ico" aria-hidden>🔒</span><small>Bloqueado</small>
          </article>
        ))}
      </div>
    </Marco>
  );
}

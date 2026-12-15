import { useEffect, useState } from "react";
import { etiquetaAviso } from "../lib/avisos";
import { fechaHora } from "../lib/formato";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Notificacion = { id: string; tipo: string; titulo: string; detalle: string; creada_en: string; leida: boolean };

// La campanita: avisos de tareas, notas, comentarios y anuncios. Se marcan leídos al abrir (los nuevos se ven resaltados esta vez).
export function Avisos({ silenciado, onCambio, onVolver }: { silenciado: boolean; onCambio(v: boolean): void; onVolver(): void }) {
  const [lista, setLista] = useState<Notificacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await supabase!.from("notificaciones").select("id,tipo,titulo,detalle,creada_en,leida").order("creada_en", { ascending: false });
      setCargando(false);
      if (r.error) return setError(true);
      setLista((r.data ?? []) as Notificacion[]);
      await supabase!.rpc("marcar_notificaciones_leidas");
    })();
  }, []);

  async function cambiar() {
    setMsg(null);
    const nuevo = !silenciado;
    const r = await supabase!.rpc("silenciar_avisos", { p_silenciar: nuevo });
    if (r.error) return setMsg("No se pudo cambiar la opción. Probá de nuevo.");
    onCambio(nuevo);
  }

  return (
    <Marco titulo="Avisos">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      <label className="fila">
        <input type="checkbox" checked={silenciado} onChange={cambiar} aria-label="Silenciar el contador de avisos" />
        <span>Silenciar el contador (los avisos se siguen guardando acá)</span>
      </label>
      {msg ? <Aviso tipo="error">{msg}</Aviso> : null}
      {error ? <Aviso tipo="error">No se pudieron cargar los avisos. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : !error && lista.length === 0 ? <p className="suave">No tenés avisos.</p> : lista.map((n) => (
        <div className={`curso${n.leida ? "" : " nuevo"}`} key={n.id}>
          <b>{etiquetaAviso(n.tipo)}</b> · {n.titulo}
          {n.detalle ? <p className="consigna">{n.detalle}</p> : null}
          <small className="suave">{fechaHora(n.creada_en)}{n.leida ? "" : " · nuevo"}</small>
        </div>
      ))}
    </Marco>
  );
}

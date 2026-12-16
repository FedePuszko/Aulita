import { useEffect, useState } from "react";
import { etiquetaAviso } from "../lib/avisos";
import { fechaHora } from "../lib/formato";
import { activarPush, desactivarPush, ErrorPush, estadoPush, TEXTO_PUSH, type EstadoPush } from "../lib/push";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Notificacion = { id: string; tipo: string; titulo: string; detalle: string; creada_en: string; leida: boolean };

// La campanita: avisos de tareas, notas, comentarios y anuncios. Se marcan leídos al abrir (los nuevos se ven resaltados esta vez).
export function Avisos({ silenciado, onCambio, onVolver }: { silenciado: boolean; onCambio(v: boolean): void; onVolver(): void }) {
  const [lista, setLista] = useState<Notificacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [push, setPush] = useState<EstadoPush | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await supabase!.from("notificaciones").select("id,tipo,titulo,detalle,creada_en,leida").order("creada_en", { ascending: false });
      setCargando(false);
      if (r.error) return setError(true);
      setLista((r.data ?? []) as Notificacion[]);
      await supabase!.rpc("marcar_notificaciones_leidas");
    })();
  }, []);

  useEffect(() => { void estadoPush().then(setPush); }, []);
  async function alternarPush() {
    setMsg(null);
    try { setPush(push === "activo" ? await desactivarPush() : await activarPush()); }
    catch (e) {
      const paso = e instanceof ErrorPush ? e.paso : "otro";
      const det = (e as Error).message.slice(0, 160);
      setMsg(paso === "guardar" ? `El servidor no pudo guardar este dispositivo (${det}).` : `Este navegador no pudo activar los avisos (${det}).`);
      setPush(await estadoPush());
    }
  }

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
      {push ? (
        <section aria-label="Avisos al celular">
          <h2>Avisos al celular</h2>
          <p className="suave">{TEXTO_PUSH[push]} El aviso solo dice que tenés algo nuevo; el detalle lo ves acá adentro. Si silenciás los avisos, tampoco te llegan al celular.</p>
          {push === "activo" || push === "desactivado" ? <button className="btn chico" onClick={alternarPush}>{push === "activo" ? "Desactivar en este dispositivo" : "Activar en este dispositivo"}</button> : null}
        </section>
      ) : null}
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

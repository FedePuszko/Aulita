import { useEffect, useState } from "react";
import { AVATARES, XP_POR_NIVEL, colorDeNivel, nivelDeXp, primerProgreso, rpcSeguro, tituloDeNivel, type Progreso } from "../lib/gamificacion";
import { Avatar } from "./Avatar";
import { Aviso, Marco } from "./Marco";

export function Perfil({ apodo, onVolver, onTutorial }: { apodo: string; onVolver(): void; onTutorial(): void }) {
  const [p, setP] = useState<Progreso | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  async function cargar() {
    const r = await rpcSeguro<Progreso[] | Progreso>("mi_progreso");
    if (r.error) return setError("No se pudo cargar tu perfil. Probá de nuevo en un rato.");
    const fila = primerProgreso(r.data);
    if (fila) setP(fila);
  }
  useEffect(() => { void cargar(); }, []);
  async function avatar(id: string) {
    setError(""); setOk("");
    const r = await rpcSeguro("elegir_avatar", { p_avatar: id });
    if (r.error) return setError("No se pudo cambiar el avatar.");
    setOk("Avatar actualizado."); await cargar();
  }
  async function visible(v: boolean) {
    setError(""); setOk("");
    const r = await rpcSeguro("ranking_visibilidad", { p_visible: v });
    if (r.error) return setError("No se pudo cambiar esa opción.");
    setOk(v ? "Vas a aparecer en el ranking." : "Ya no aparecés en el ranking. Solo vos ves tu posición."); await cargar();
  }
  const { nivel, enNivel } = nivelDeXp(p?.xp_total ?? 0);
  return (
    <Marco titulo="Mi perfil">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">{error}</Aviso> : null}{ok ? <Aviso tipo="ok">{ok}</Aviso> : null}
      {p ? (
        <>
          <div className="fila"><Avatar id={p.avatar} tam={56} /><div><b>{apodo}</b><br /><span style={{ color: colorDeNivel(nivel) }} aria-hidden>◆ </span><span aria-label="Nivel y título">Nivel {nivel} · {tituloDeNivel(nivel)}</span></div></div>
          <div className="barra"><i style={{ width: `${(enNivel / XP_POR_NIVEL) * 100}%` }} /></div>
          <small>{enNivel} / {XP_POR_NIVEL} XP · {p.xp_total} XP en total</small>
          <p>🔥 Racha: <b>{p.racha_actual}</b> días · récord <b>{p.racha_maxima}</b> · 🏆 Logros: <b>{p.logros}</b></p>
          <h2>Elegí tu avatar</h2>
          <div className="avatares" role="radiogroup" aria-label="Avatar">
            {AVATARES.map((a) => (
              <button key={a.id} role="radio" aria-checked={p.avatar === a.id} aria-label={`Avatar ${a.id}`} className={`av-op${p.avatar === a.id ? " on" : ""}`} onClick={() => avatar(a.id)}><Avatar id={a.id} tam={44} /></button>
            ))}
          </div>
          <h2>Ranking</h2>
          <label className="fila"><input type="checkbox" checked={p.ranking_visible} onChange={(e) => visible(e.target.checked)} aria-label="Aparecer en el ranking del curso" /><span>Aparecer en el ranking del curso (con apodo y avatar)</span></label>
          <button className="btn chico sec" onClick={onTutorial}>Repetir el tutorial</button>
        </>
      ) : !error ? <p className="suave">Cargando…</p> : null}
    </Marco>
  );
}

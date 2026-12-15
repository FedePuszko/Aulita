import { avatarDe, esAvatarDocente } from "../lib/gamificacion";

export function Avatar({ id, tam = 40 }: { id: string; tam?: number }) {
  const a = avatarDe(id);
  return (
    <span className="avatar" role="img" aria-label="Avatar" style={{ width: tam, height: tam, background: a.fondo, fontSize: tam * 0.55 }}>
      {a.emoji}{esAvatarDocente(a.id) ? <i className="birrete" aria-hidden>🎓</i> : null}
    </span>
  );
}

import { useEffect, useState } from "react";
import { ordenarAnuncios } from "../lib/avisos";
import { fechaHora } from "../lib/formato";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";

type Anuncio = { id: string; titulo: string; texto: string; fijado: boolean; creado_en: string; materia_id: string | null };

// Anuncios del curso. Al abrir la pantalla quedan marcados como leídos.
export function Anuncios({ onVolver }: { onVolver(): void }) {
  const [lista, setLista] = useState<Anuncio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    void (async () => {
      const r = await supabase!.from("anuncios").select("id,titulo,texto,fijado,creado_en,materia_id").order("creado_en", { ascending: false });
      setCargando(false);
      if (r.error) return setError(true);
      setLista(ordenarAnuncios((r.data ?? []) as Anuncio[]));
      await supabase!.rpc("marcar_anuncios_leidos");
    })();
  }, []);

  return (
    <Marco titulo="Anuncios">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudieron cargar los anuncios. Probá de nuevo en un rato.</Aviso> : null}
      {cargando ? <p className="suave">Cargando…</p> : !error && lista.length === 0 ? <p className="suave">Todavía no hay anuncios.</p> : lista.map((a) => (
        <article className="curso" key={a.id}>
          <b>{a.fijado ? "📌 " : ""}{a.titulo}</b>
          <p className="consigna">{a.texto}</p>
          <small className="suave">{fechaHora(a.creado_en)}</small>
        </article>
      ))}
    </Marco>
  );
}

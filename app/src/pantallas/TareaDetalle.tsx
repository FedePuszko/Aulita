import { useCallback, useEffect, useState } from "react";
import { ETIQUETA, EXTENSIONES, MAX_ARCHIVOS, estadoDe, fechaCorta, nombreSeguro, tamano, validarArchivos, vencida } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { Comentarios } from "./Comentarios";
import { Cuestionario } from "./Cuestionario";
import { Foro } from "./Foro";
import { Aviso, Marco } from "./Marco";

type Detalle = { id: string; titulo: string; consigna: string; fecha_limite: string | null; duracion: string; bimestre: number; xp: number; con_nota: boolean; obligatoria: boolean; cuestionario?: boolean };
type Item = { id: string; texto: string };
type Criterio = { id: string; nombre: string; peso: number; descripcion: string };
type Entrega = { id: string; estado: string; envio: number; checks: string[]; nota: number | null; devolucion: string | null; xp_otorgado: number };

// Mensajes de la base que se pueden mostrar tal cual (son nuestros); el resto se reemplaza por uno genérico.
const CONOCIDOS = ["Ya está entregada o completa", "Tipo de archivo no permitido", "Se entregan entre 1 y 3 archivos", "Archivos repetidos"];
const mensaje = (e: { message: string }) => CONOCIDOS.find((c) => e.message.includes(c)) ?? "No se pudo enviar la entrega. Probá de nuevo.";

export function TareaDetalle({ id, onVolver }: { id: string; onVolver(): void }) {
  const [d, setD] = useState<Detalle | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [criterios, setCriterios] = useState<Criterio[]>([]);
  const [e, setE] = useState<Entrega | null>(null);
  const [enviados, setEnviados] = useState<string[]>([]);
  const [material, setMaterial] = useState<{ id: string; archivo: string; nombre: string | null }[]>([]);
  const [niveles, setNiveles] = useState<Record<string, number>>({});
  const [checks, setChecks] = useState<string[]>([]);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [confirmo, setConfirmo] = useState(false);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const [t, it, cr, en, ma] = await Promise.all([
      supabase!.from("tareas").select("id,titulo,consigna,fecha_limite,duracion,bimestre,xp,con_nota,obligatoria,cuestionario").eq("id", id).maybeSingle(),
      supabase!.from("tarea_items").select("id,texto").eq("tarea_id", id).order("orden"),
      supabase!.from("tarea_criterios").select("id,nombre,peso,descripcion").eq("tarea_id", id).order("orden"),
      supabase!.from("tarea_entregas").select("id,estado,envio,checks,nota,devolucion,xp_otorgado").eq("tarea_id", id).maybeSingle(),
      supabase!.from("tarea_archivos").select("id,archivo,nombre").eq("tarea_id", id),
    ]);
    setCargando(false);
    if (t.error || it.error || cr.error || en.error || !t.data) return setMsg({ t: "error", x: "No se pudo abrir la tarea." });
    const ent = (en.data ?? null) as Entrega | null;
    let nombres: string[] = []; const nv: Record<string, number> = {};
    if (ent) {
      const [ar, pu] = await Promise.all([
        supabase!.from("tarea_entrega_archivos").select("nombre,envio").eq("entrega_id", ent.id),
        supabase!.from("entrega_puntajes").select("criterio_id,nivel").eq("entrega_id", ent.id),
      ]);
      nombres = ((ar.data ?? []) as { nombre: string | null; envio: number }[]).filter((a) => a.envio === ent.envio).map((a) => a.nombre ?? "archivo");
      for (const p of (pu.data ?? []) as { criterio_id: string; nivel: number }[]) nv[p.criterio_id] = p.nivel;
    }
    setMaterial(ma.error ? [] : ((ma.data ?? []) as { id: string; archivo: string; nombre: string | null }[]));
    setD(t.data as Detalle); setItems((it.data ?? []) as Item[]); setCriterios((cr.data ?? []) as Criterio[]);
    setE(ent); setEnviados(nombres); setNiveles(nv); setChecks(ent?.checks ?? []);
  }, [id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const estado = estadoDe(e);
  const puedeEntregar = estado === "pendiente" || estado === "a_corregir";

  async function abrirMaterial(m: { archivo: string; nombre: string | null }) {
    const r = await supabase!.storage.from("material").createSignedUrl(m.archivo, 60, { download: m.nombre ?? true });
    if (r.error || !r.data?.signedUrl) return setMsg({ t: "error", x: "No se pudo abrir el archivo. Probá de nuevo." });
    window.open(r.data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function entregar() {
    const problema = validarArchivos(archivos);
    if (problema) return setMsg({ t: "error", x: problema });
    if (!confirmo) return setMsg({ t: "error", x: "Confirmá que tus archivos no tienen datos personales." });
    setOcupado(true); setMsg(null);
    const { data } = await supabase!.auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) { setOcupado(false); return setMsg({ t: "error", x: "Se cerró tu sesión. Volvé a entrar." }); }
    const marca = Date.now(); const rutas: string[] = [];
    for (let i = 0; i < archivos.length; i++) {
      const ruta = `${uid}/${id}/${marca}-${i + 1}-${nombreSeguro(archivos[i].name)}`;
      const s = await supabase!.storage.from("entregas").upload(ruta, archivos[i], { upsert: false });
      if (s.error) { setOcupado(false); return setMsg({ t: "error", x: `No se pudo subir "${archivos[i].name}". No se envió nada: probá de nuevo.` }); }
      rutas.push(ruta);
    }
    const r = await supabase!.rpc("enviar_tarea", { p_tarea: id, p_archivos: rutas, p_nombres: archivos.map((a) => a.name.slice(0, 120)), p_checks: checks });
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: mensaje(r.error) });
    setArchivos([]); setConfirmo(false);
    setMsg({ t: "ok", x: "¡Entregado! Tu profe lo va a revisar." });
    await cargar();
  }

  if (cargando) return <Marco titulo="Tarea"><p className="suave">Cargando…</p></Marco>;
  if (!d) return <Marco titulo="Tarea"><button className="btn chico sec" onClick={onVolver}>← Volver a mis tareas</button>{msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}</Marco>;

  return (
    <Marco titulo={d.titulo}>
      <button className="btn chico sec" onClick={onVolver}>← Volver a mis tareas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p><em className={`chip ${estado}`}>{ETIQUETA[estado]}</em>{" "}
        <small className="suave">
          {d.bimestre}.º bimestre · {d.duracion} · vence {fechaCorta(d.fecha_limite)}{vencida(d.fecha_limite, estado) ? " (vencida)" : ""} · {d.xp} XP
          · {d.con_nota ? "lleva nota" : "sin nota"} · {d.obligatoria ? "obligatoria" : "opcional"}
        </small></p>

      {d.consigna ? <><h2>Consigna</h2><p className="consigna">{d.consigna}</p></> : null}
      {material.length ? (
        <>
          <h2>Material de tu profe</h2>
          {material.map((m) => (
            <div className="fila" key={m.id}>
              <span>{m.nombre ?? "archivo"}</span>
              <button className="btn chico sec" onClick={() => abrirMaterial(m)} aria-label={`Descargar ${m.nombre ?? "archivo"}`}>Descargar</button>
            </div>
          ))}
        </>
      ) : null}

      {estado === "a_corregir" && e?.devolucion ? <><h2>Lo que te pidió tu profe</h2><Aviso tipo="error">{e.devolucion}</Aviso></> : null}
      {estado === "entregada" ? <Aviso tipo="info">Entregaste esta tarea. Tu profe la va a revisar.</Aviso> : null}
      {estado === "completa" ? (
        <Aviso tipo="ok">¡Completa!{e?.nota != null ? ` Tu nota: ${e.nota}.` : ""}{e && e.xp_otorgado > 0 ? ` Ganaste ${e.xp_otorgado} XP.` : ""}{e?.devolucion ? ` Devolución: ${e.devolucion}` : ""}</Aviso>
      ) : null}

      {items.length > 0 ? (
        <>
          <h2>Checklist</h2>
          {items.map((it) => (
            <label className="check" key={it.id}>
              <input type="checkbox" disabled={!puedeEntregar} checked={checks.includes(it.id)}
                onChange={(ev) => setChecks(ev.target.checked ? [...checks, it.id] : checks.filter((c) => c !== it.id))} /> {it.texto}
            </label>
          ))}
        </>
      ) : null}

      {criterios.length > 0 ? (
        <>
          <h2>Cómo se evalúa</h2>
          {criterios.map((c) => (
            <div className="fila" key={c.id}>
              <span><b>{c.nombre}</b> <small className="suave">({c.peso}%)</small>{c.descripcion ? <><br /><small className="suave">{c.descripcion}</small></> : null}</span>
              {estado === "completa" && niveles[c.id] ? <em className="chip aprobado">nivel {niveles[c.id]} de 4</em> : null}
            </div>
          ))}
        </>
      ) : null}

      {e && enviados.length > 0 ? (
        <><h2>Lo que entregaste{e.envio > 1 ? ` (envío ${e.envio})` : ""}</h2><ul>{enviados.map((n, i) => <li key={i}>{n}</li>)}</ul></>
      ) : null}

      {d.cuestionario ? <Cuestionario tareaId={id} puedeResponder={puedeEntregar} onEnviado={cargar} /> : null}

      {puedeEntregar && !d.cuestionario ? (
        <>
          <h2>{estado === "a_corregir" ? "Volver a entregar" : "Entregar"}</h2>
          <label className="campo"><span>Archivos (hasta {MAX_ARCHIVOS}, 10 MB cada uno)</span>
            <input type="file" multiple accept={EXTENSIONES.map((x) => "." + x).join(",")} aria-label="Archivos para entregar"
              onChange={(ev) => { setArchivos(Array.from(ev.target.files ?? [])); setMsg(null); }} />
          </label>
          <p className="suave">Se aceptan {EXTENSIONES.map((x) => "." + x).join(", ")}.</p>
          {archivos.length > 0 ? <ul aria-label="Archivos elegidos">{archivos.map((a, i) => <li key={i}>{a.name} <small className="suave">({tamano(a.size)})</small></li>)}</ul> : null}
          <label className="check">
            <input type="checkbox" checked={confirmo} onChange={(ev) => setConfirmo(ev.target.checked)} /> Confirmo que mis archivos no tienen datos personales (nombres reales, teléfonos, claves ni contraseñas).
          </label>
          <button className="btn" disabled={ocupado} onClick={entregar}>{ocupado ? "Enviando…" : estado === "a_corregir" ? "Entregar de nuevo" : "Entregar"}</button>
        </>
      ) : null}

      <Comentarios tareaId={id} esProfe={false} />
      <Foro tareaId={id} esProfe={false} />
    </Marco>
  );
}

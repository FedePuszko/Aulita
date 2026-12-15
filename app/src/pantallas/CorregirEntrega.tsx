import { useCallback, useEffect, useState } from "react";
import { argumentosCorreccion, errorCorreccion, ETIQUETA_NIVEL, leerNota, MAX_DEVOLUCION, NIVELES, notaSugerida, type Niveles } from "../lib/correccion";
import { ETIQUETA, estadoDe } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { rpcSeguro } from "../lib/gamificacion";
import { Comentarios } from "./Comentarios";
import { Aviso, Marco } from "./Marco";
import type { TareaCorregible } from "./DocenteEntregas";

type Entrega = { id: string; estudiante_id?: string; estado: string; envio: number; checks: string[]; nota: number | null; devolucion: string | null; xp_otorgado: number };
type Criterio = { id: string; nombre: string; peso: number; descripcion: string };
type Item = { id: string; texto: string };
type Archivo = { archivo: string; nombre: string | null; envio: number };

// Mensajes de la base que se pueden mostrar tal cual (son nuestros); el resto se reemplaza por uno genérico.
const CONOCIDOS = ["Esa entrega ya no está para corregir", "Pedir correcciones exige una devolución", "La nota va de 1 a 10", "Esta tarea no lleva nota", "Rúbrica inválida", "Sin permiso"];
const mensaje = (e: { message: string }) => CONOCIDOS.find((c) => e.message.includes(c)) ?? "No se pudo guardar la corrección. Probá de nuevo.";

export function CorregirEntrega({ tarea, entregaId, apodo, onVolver }: { tarea: TareaCorregible; entregaId: string; apodo: string; onVolver(ok?: string): void }) {
  const [e, setE] = useState<Entrega | null>(null);
  const [criterios, setCriterios] = useState<Criterio[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [niveles, setNiveles] = useState<Niveles>({});
  const [notaTexto, setNotaTexto] = useState<string | null>(null); // null: todavía se usa la sugerida
  const [devolucion, setDevolucion] = useState("");
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [respuestas, setRespuestas] = useState<{ orden: number; tipo: string; enunciado: string; opcion: string | null; acerto: boolean | null; texto: string | null }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    const [en, cr, it, ar, pu] = await Promise.all([
      supabase!.from("tarea_entregas").select("id,estudiante_id,estado,envio,checks,nota,devolucion,xp_otorgado").eq("id", entregaId).maybeSingle(),
      supabase!.from("tarea_criterios").select("id,nombre,peso,descripcion").eq("tarea_id", tarea.id).order("orden"),
      supabase!.from("tarea_items").select("id,texto").eq("tarea_id", tarea.id).order("orden"),
      supabase!.from("tarea_entrega_archivos").select("archivo,nombre,envio").eq("entrega_id", entregaId),
      supabase!.from("entrega_puntajes").select("criterio_id,nivel").eq("entrega_id", entregaId),
    ]);
    setCargando(false);
    const entrega = (en.data ?? null) as Entrega | null;
    if (en.error || cr.error || it.error || ar.error || pu.error || !entrega) return setMsg({ t: "error", x: "No se pudo abrir la entrega." });
    const nv: Niveles = {};
    for (const p of (pu.data ?? []) as { criterio_id: string; nivel: number }[]) nv[p.criterio_id] = p.nivel;
    const rs = entrega.estudiante_id ? await rpcSeguro<typeof respuestas>("cuestionario_respuestas_de", { p_tarea: tarea.id, p_estudiante: entrega.estudiante_id }) : null;
    setRespuestas(rs && Array.isArray(rs.data) && rs.data.some((x) => x.opcion || x.texto) ? rs.data : []);
    setE(entrega); setCriterios((cr.data ?? []) as Criterio[]); setItems((it.data ?? []) as Item[]);
    setArchivos(((ar.data ?? []) as Archivo[]).filter((a) => a.envio === entrega.envio)); setNiveles(nv);
  }, [entregaId, tarea.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  async function descargar(a: Archivo) {
    await supabase!.rpc("registrar_apertura", { p_ruta: a.archivo }); // deja constancia de quién abrió la entrega
    const r = await supabase!.storage.from("entregas").createSignedUrl(a.archivo, 60, { download: a.nombre ?? true });
    if (r.error || !r.data?.signedUrl) return setMsg({ t: "error", x: "No se pudo abrir el archivo. Probá de nuevo." });
    window.open(r.data.signedUrl, "_blank", "noopener,noreferrer");
  }

  const sugerida = notaSugerida(criterios, niveles);
  const notaVisible = notaTexto ?? (sugerida !== null ? String(sugerida).replace(".", ",") : "");

  async function corregir(resultado: "completa" | "a_corregir") {
    const datos = { resultado, conNota: tarea.con_nota, criterios: criterios.map((c) => ({ id: c.id, peso: c.peso })), niveles, notaTexto: notaVisible, devolucion };
    const problema = errorCorreccion(datos);
    if (problema) return setMsg({ t: "error", x: problema });
    setOcupado(true); setMsg(null);
    const r = await supabase!.rpc("corregir_tarea", argumentosCorreccion(entregaId, datos));
    setOcupado(false);
    if (r.error) return setMsg({ t: "error", x: mensaje(r.error) });
    onVolver(resultado === "completa" ? `Entrega de ${apodo} completa.` : `Le pediste correcciones a ${apodo}.`);
  }

  if (cargando) return <Marco titulo="Corregir"><p className="suave">Cargando…</p></Marco>;
  if (!e) return <Marco titulo="Corregir"><button className="btn chico sec" onClick={() => onVolver()}>← Volver a las entregas</button>{msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}</Marco>;

  const estado = estadoDe(e);
  const editable = estado === "entregada";
  return (
    <Marco titulo={`${apodo} · ${tarea.titulo}`}>
      <button className="btn chico sec" onClick={() => onVolver()}>← Volver a las entregas</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}
      <p><em className={`chip ${estado}`}>{ETIQUETA[estado]}</em> <small className="suave">envío {e.envio}</small></p>
      {!editable ? <Aviso tipo="info">Esta entrega ya fue corregida{estado === "a_corregir" ? ": está esperando que el estudiante la vuelva a entregar" : ""}.</Aviso> : null}

      {respuestas.length ? (
        <>
          <h2>Respuestas del cuestionario</h2>
          {respuestas.map((x) => (
            <div className="curso" key={x.orden} aria-label={`Respuesta ${x.orden}`}>
              <b>{x.orden}. {x.enunciado}</b>
              {x.tipo === "multiple" ? <p>{x.opcion ?? "Sin respuesta"} {x.acerto ? <em className="chip completa">correcta</em> : <em className="chip a_corregir">incorrecta</em>}</p> : <p className="consigna">{x.texto ?? "Sin respuesta"}</p>}
            </div>
          ))}
          <p className="suave">Las de opción múltiple ya están corregidas; completá la nota considerando también las preguntas a desarrollar.</p>
        </>
      ) : null}
      <h2>Archivos entregados</h2>
      <p className="suave">Se descargan, no se ejecutan. Abrilos sabiendo que pueden no ser seguros.</p>
      {archivos.length === 0 ? <p className="suave">No hay archivos en este envío.</p> : archivos.map((a, i) => (
        <div className="fila" key={i}>
          <span>{a.nombre ?? "archivo"}</span>
          <button className="btn chico sec" onClick={() => descargar(a)} aria-label={`Descargar ${a.nombre ?? "archivo"}`}>Descargar</button>
        </div>
      ))}

      {items.length > 0 ? (
        <>
          <h2>Checklist del estudiante</h2>
          {items.map((it) => <p className="check" key={it.id}>{e.checks.includes(it.id) ? "✅" : "⬜"} {it.texto}</p>)}
        </>
      ) : null}

      {criterios.length > 0 ? (
        <>
          <h2>Rúbrica</h2>
          {criterios.map((c) => (
            <div className="fila" key={c.id}>
              <span><b>{c.nombre}</b> <small className="suave">({c.peso}%)</small>{c.descripcion ? <><br /><small className="suave">{c.descripcion}</small></> : null}</span>
              <select className="entrada corta" disabled={!editable} value={niveles[c.id] ?? ""} aria-label={`Nivel de ${c.nombre}`}
                onChange={(ev) => setNiveles({ ...niveles, [c.id]: Number(ev.target.value) })}>
                <option value="">—</option>
                {NIVELES.map((n) => <option key={n} value={n}>{ETIQUETA_NIVEL[n]}</option>)}
              </select>
            </div>
          ))}
        </>
      ) : null}

      <h2>Resultado</h2>
      {tarea.con_nota ? (
        <>
          {editable && sugerida !== null ? <p className="suave" role="status">Nota sugerida por la rúbrica: {String(sugerida).replace(".", ",")}. Podés cambiarla.</p> : null}
          <label className="campo"><span>Nota final (1 a 10)</span>
            <input inputMode="decimal" maxLength={4} disabled={!editable} aria-label="Nota final"
              value={editable ? notaVisible : e.nota != null ? String(e.nota).replace(".", ",") : ""}
              onChange={(ev) => setNotaTexto(ev.target.value)} aria-invalid={editable && notaVisible !== "" && leerNota(notaVisible) === null} />
          </label>
        </>
      ) : <p className="suave">Esta tarea no lleva nota.</p>}
      {editable ? (
        <label className="campo"><span>Devolución para el estudiante <small className="suave">(obligatoria si pedís correcciones)</small></span>
          <textarea className="entrada" rows={4} maxLength={MAX_DEVOLUCION} value={devolucion} aria-label="Devolución" onChange={(ev) => setDevolucion(ev.target.value)} />
        </label>
      ) : e.devolucion ? <><h2>Devolución</h2><p className="consigna">{e.devolucion}</p></> : null}
      {!editable && estado === "completa" && e.xp_otorgado > 0 ? <p className="suave">XP otorgado: {e.xp_otorgado}.</p> : null}

      {editable ? (
        <>
          <button className="btn" disabled={ocupado} onClick={() => corregir("completa")}>{ocupado ? "Guardando…" : `Marcar completa${tarea.xp > 0 ? ` (+${tarea.xp} XP)` : ""}`}</button>
          <button className="btn sec" disabled={ocupado} onClick={() => corregir("a_corregir")}>Pedir correcciones</button>
        </>
      ) : null}
      {e.estudiante_id ? <Comentarios tareaId={tarea.id} estudianteId={e.estudiante_id} esProfe apodo={apodo} /> : null}
    </Marco>
  );
}

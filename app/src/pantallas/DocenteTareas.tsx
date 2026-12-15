import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../lib/supabase";
import { Aviso, Campo, Marco } from "./Marco";
import { DocenteEntregas } from "./DocenteEntregas";
import { DocenteAsistencia } from "./DocenteAsistencia";
import { DocenteCuestionario } from "./DocenteCuestionario";
import { DocenteLogros } from "./DocenteLogros";
import { Foro } from "./Foro";
import { DocenteMaterial } from "./DocenteMaterial";
import { DocenteNotas } from "./DocenteNotas";
import { DocenteProgreso } from "./DocenteProgreso";
import { DocenteRecorrido } from "./DocenteRecorrido";
import { DocenteRecursos } from "./DocenteRecursos";

export type MateriaAbierta = { id: string; nombre: string; color: string; curso: string };
type Tarea = { id: string; titulo: string; estado: "borrador" | "publicada"; fecha_limite: string | null; xp: number; bimestre: number; con_nota: boolean; archivada?: boolean };
type Criterio = { nombre: string; peso: string; descripcion: string };
type Form = {
  id?: string; publicada?: boolean; conEntregas?: boolean; titulo: string; consigna: string; conNota: boolean; obligatoria: boolean; fecha: string;
  duracion: string; bimestre: string; xp: string; items: string[]; criterios: Criterio[];
};
const XP = [0, 50, 100, 150, 200];
const vacio = (): Form => ({ titulo: "", consigna: "", conNota: true, obligatoria: true, fecha: "", duracion: "semanal", bimestre: "4", xp: "100", items: [], criterios: [] });

// Mensajes de la base que se pueden mostrar tal cual (son nuestros). El resto se reemplaza por uno genérico.
const CONOCIDOS = ["Falta la fecha límite", "Los pesos de la rúbrica tienen que sumar 100", "La tarea ya está publicada", "Sin permiso",
  "La tarea ya tiene entregas: no se puede eliminar", "Con entregas solo se puede cambiar título, consigna y fecha límite"];
const mensaje = (e: { message: string } | null, generico: string) => (e && CONOCIDOS.some((c) => e.message.includes(c)) ? e.message : generico);

export const sumaPesos = (c: Criterio[]) => c.reduce((a, x) => a + (parseInt(x.peso, 10) || 0), 0);

export function DocenteTareas({ materia, onVolver }: { materia: MateriaAbierta; onVolver(): void }) {
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [f, setF] = useState<Form | null>(null);
  const [msg, setMsg] = useState<{ t: "ok" | "error" | "info"; x: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [porCorregir, setPorCorregir] = useState<Record<string, number>>({});
  const [verEntregas, setVerEntregas] = useState<Tarea | null>(null);
  const [verNotas, setVerNotas] = useState(false);
  const [verAsistencia, setVerAsistencia] = useState(false);
  const [sub, setSub] = useState<null | "recorrido" | "recursos" | "progreso" | "logros">(null);
  const [verMaterial, setVerMaterial] = useState<Tarea | null>(null);
  const [verCuest, setVerCuest] = useState<Tarea | null>(null);
  const [verForo, setVerForo] = useState<Tarea | null>(null);
  const [avisosForo, setAvisosForo] = useState<Record<string, number>>({});
  const [verArchivadas, setVerArchivadas] = useState(false);

  const cargar = useCallback(async () => {
    const r = await supabase!.from("tareas").select("id,titulo,estado,fecha_limite,xp,bimestre,con_nota,archivada").eq("materia_id", materia.id).order("fecha_limite");
    if (r.error) return setMsg({ t: "error", x: "No se pudieron cargar las tareas." });
    const lista = (r.data ?? []) as Tarea[];
    setTareas(lista);
    const e = await supabase!.from("tarea_entregas").select("tarea_id,estado");
    if (!e.error) {
      const cuenta: Record<string, number> = {};
      for (const x of (e.data ?? []) as { tarea_id: string; estado: string }[]) {
        if (x.estado === "entregada" && lista.some((t) => t.id === x.tarea_id)) cuenta[x.tarea_id] = (cuenta[x.tarea_id] ?? 0) + 1;
      }
      setPorCorregir(cuenta);
    }
  }, [materia.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  function errorForm(x: Form, publicar: boolean): string {
    if (!x.titulo.trim()) return "Escribí el título de la tarea.";
    if (x.items.some((i) => !i.trim())) return "Hay ítems del checklist vacíos: completalos o quitalos.";
    if (x.criterios.some((c) => !c.nombre.trim() || !(parseInt(c.peso, 10) >= 1 && parseInt(c.peso, 10) <= 100))) return "Cada criterio necesita un nombre y un peso de 1 a 100.";
    if (publicar && !x.fecha) return x.publicada ? "Una tarea publicada necesita su fecha límite." : "Para publicar hace falta la fecha límite.";
    if (publicar && x.criterios.length > 0 && sumaPesos(x.criterios) !== 100) return `Los pesos de la rúbrica suman ${sumaPesos(x.criterios)}: tienen que sumar 100.`;
    return "";
  }

  async function editar(t: Tarea) {
    setMsg(null);
    const [d, it, cr] = await Promise.all([
      supabase!.from("tareas").select("id,titulo,consigna,con_nota,obligatoria,fecha_limite,duracion,bimestre,xp").eq("id", t.id).maybeSingle(),
      supabase!.from("tarea_items").select("texto").eq("tarea_id", t.id).order("orden"),
      supabase!.from("tarea_criterios").select("nombre,peso,descripcion").eq("tarea_id", t.id).order("orden"),
    ]);
    const x = d.data as null | { id: string; titulo: string; consigna: string; con_nota: boolean; obligatoria: boolean; fecha_limite: string | null; duracion: string; bimestre: number; xp: number };
    if (d.error || it.error || cr.error || !x) return setMsg({ t: "error", x: "No se pudo abrir la tarea para editarla." });
    let conEntregas = false;
    if (t.estado === "publicada") {
      const en = await supabase!.from("tarea_entregas").select("id").eq("tarea_id", t.id).limit(1);
      if (en.error) return setMsg({ t: "error", x: "No se pudo abrir la tarea para editarla." });
      conEntregas = (en.data ?? []).length > 0;
    }
    setF({
      id: x.id, publicada: t.estado === "publicada", conEntregas, titulo: x.titulo, consigna: x.consigna, conNota: x.con_nota, obligatoria: x.obligatoria, fecha: x.fecha_limite ?? "",
      duracion: x.duracion, bimestre: String(x.bimestre), xp: String(x.xp),
      items: ((it.data ?? []) as { texto: string }[]).map((i) => i.texto),
      criterios: ((cr.data ?? []) as { nombre: string; peso: number; descripcion: string }[]).map((c) => ({ nombre: c.nombre, peso: String(c.peso), descripcion: c.descripcion })),
    });
  }

  async function guardar(publicar: boolean) {
    if (!f) return;
    const e = errorForm(f, publicar || !!f.publicada);
    if (e) return setMsg({ t: "error", x: e });
    setOcupado(true); setMsg(null);
    const datos = {
      p_titulo: f.titulo.trim(), p_consigna: f.consigna.trim(), p_con_nota: f.conNota, p_obligatoria: f.obligatoria,
      p_fecha: f.fecha || null, p_duracion: f.duracion, p_bimestre: parseInt(f.bimestre, 10), p_xp: parseInt(f.xp, 10),
      p_items: f.items.map((i) => i.trim()),
      p_criterios: f.criterios.map((c) => ({ nombre: c.nombre.trim(), peso: parseInt(c.peso, 10), descripcion: c.descripcion.trim() })),
    };
    const r = f.id
      ? await supabase!.rpc("editar_tarea", { p_tarea: f.id, ...datos })
      : await supabase!.rpc("crear_tarea", { p_materia: materia.id, ...datos });
    if (r.error) { setOcupado(false); return setMsg({ t: "error", x: mensaje(r.error, "No se pudo guardar la tarea. Revisá los datos.") }); }
    if (f.publicada) {
      setOcupado(false); setF(null); setMsg({ t: "ok", x: "Tarea actualizada. Si cambiaste el título, la consigna o la fecha, los estudiantes reciben un aviso." });
      return cargar();
    }
    const idTarea = f.id ?? (r.data as string);
    if (publicar) {
      const p = await supabase!.rpc("publicar_tarea", { p_tarea: idTarea });
      setOcupado(false);
      if (p.error) { setF(null); await cargar(); return setMsg({ t: "error", x: `La tarea quedó guardada como borrador, pero no se pudo publicar. ${mensaje(p.error, "")}` }); }
      setF(null); setMsg({ t: "ok", x: "Tarea publicada. Los estudiantes del curso ya la ven." });
    } else {
      setOcupado(false); setF(null); setMsg({ t: "ok", x: f.id ? "Borrador actualizado." : "Borrador guardado. Publicalo cuando esté lista." });
    }
    await cargar();
  }
  async function publicar(t: Tarea) {
    const p = await supabase!.rpc("publicar_tarea", { p_tarea: t.id });
    setMsg(p.error ? { t: "error", x: mensaje(p.error, "No se pudo publicar.") } : { t: "ok", x: `Publicada: ${t.titulo}.` });
    await cargar();
  }
  async function eliminar(t: Tarea) {
    const borrador = t.estado === "borrador";
    if (!confirm(borrador ? `¿Eliminar el borrador "${t.titulo}"?`
      : `¿Eliminar la tarea publicada "${t.titulo}"? Los estudiantes dejan de verla. Solo se puede si nadie entregó. No se puede deshacer.`)) return;
    const r = await supabase!.rpc("eliminar_tarea", { p_tarea: t.id });
    setMsg(r.error ? { t: "error", x: mensaje(r.error, "No se pudo eliminar.") } : { t: "ok", x: borrador ? "Borrador eliminado." : "Tarea eliminada." });
    await cargar();
  }

  async function archivar(t: Tarea) {
    const nuevo = !t.archivada;
    if (nuevo && !confirm(`¿Archivar "${t.titulo}"? Los estudiantes dejan de verla y de poder entregarla. Las entregas y notas se conservan. La podés restaurar.`)) return;
    const r = await supabase!.rpc("archivar_tarea", { p_tarea: t.id, p_archivar: nuevo });
    setMsg(r.error ? { t: "error", x: "No se pudo cambiar el estado de la tarea." } : { t: "ok", x: nuevo ? "Tarea archivada." : "Tarea restaurada." });
    await cargar();
  }

  if (sub === "recorrido") return <DocenteRecorrido materia={materia} onVolver={() => setSub(null)} />;
  if (sub === "recursos") return <DocenteRecursos materia={materia} onVolver={() => setSub(null)} />;
  if (sub === "logros") return <DocenteLogros materia={materia} onVolver={() => setSub(null)} />;
  if (sub === "progreso") return <DocenteProgreso materia={materia} onVolver={() => setSub(null)} />;
  if (verCuest) return <DocenteCuestionario tarea={verCuest} materia={materia} onVolver={() => setVerCuest(null)} />;
  if (verForo) return <Marco titulo={`Foro · ${verForo.titulo}`}><button className="btn chico sec" onClick={() => { setVerForo(null); void cargar(); }}>← Volver a las tareas</button><Foro tareaId={verForo.id} esProfe /></Marco>;
  if (verMaterial) return <DocenteMaterial tarea={verMaterial} materia={materia} onVolver={() => setVerMaterial(null)} />;
  if (verAsistencia) return <DocenteAsistencia materia={materia} onVolver={() => setVerAsistencia(false)} />;
  if (verNotas) return <DocenteNotas materia={materia} onVolver={() => setVerNotas(false)} />;
  if (verEntregas) return <DocenteEntregas tarea={verEntregas} materia={materia} onVolver={() => { setVerEntregas(null); void cargar(); }} />;

  const set = (parcial: Partial<Form>) => setF({ ...f!, ...parcial });
  const total = f ? sumaPesos(f.criterios) : 0;

  return (
    <Marco titulo={materia.nombre}>
      <p className="suave">{materia.curso}</p>
      <button className="btn chico sec" onClick={onVolver}>← Volver al panel</button>
      <button className="btn chico" onClick={() => setVerNotas(true)}>Notas de la materia</button>
      <button className="btn chico" onClick={() => setVerAsistencia(true)}>Asistencia</button>
      <button className="btn chico" onClick={() => setSub("recorrido")}>Recorrido</button>
      <button className="btn chico" onClick={() => setSub("recursos")}>Recursos</button>
      <button className="btn chico" onClick={() => setSub("progreso")}>Progreso</button>
      <button className="btn chico" onClick={() => setSub("logros")}>Logros</button>
      {msg ? <Aviso tipo={msg.t}>{msg.x}</Aviso> : null}

      {!f ? (
        <>
          <button className="btn" onClick={() => { setMsg(null); setF(vacio()); }}>Nueva tarea</button>
          <h2>Tareas</h2>
          {tareas.some((x) => x.archivada) ? <label className="fila"><input type="checkbox" checked={verArchivadas} onChange={(e) => setVerArchivadas(e.target.checked)} aria-label="Mostrar tareas archivadas" /><span>Mostrar tareas archivadas</span></label> : null}
          {tareas.length === 0 ? <p className="suave">Todavía no hay tareas en esta materia.</p> : tareas.filter((x) => verArchivadas || !x.archivada).map((t) => (
            <div className="fila" key={t.id}>
              <span>
                <b>{t.titulo}</b> <em className={`chip ${t.estado === "publicada" ? "aprobado" : "pendiente"}`}>{t.estado}</em>{t.archivada ? <em className="chip"> archivada</em> : null}<br />
                <small className="suave">{t.bimestre}.º bimestre · {t.fecha_limite ? `vence ${t.fecha_limite.split("-").reverse().join("/")}` : "sin fecha"} · {t.xp} XP · {t.con_nota ? "con nota" : "sin nota"}</small>
              </span>
              <span className="acciones">
                {t.estado === "publicada" ? (
                  <button className="btn chico" onClick={() => setVerEntregas(t)}>Entregas{porCorregir[t.id] ? ` · ${porCorregir[t.id]} por corregir` : ""}</button>
                ) : null}
                <button className="btn chico sec" onClick={() => setVerMaterial(t)} aria-label={`Material de ${t.titulo}`}>Material</button>
                <button className="btn chico sec" onClick={() => setVerCuest(t)} aria-label={`Cuestionario de ${t.titulo}`}>Cuestionario</button>
                {t.estado === "publicada" ? <button className="btn chico sec" onClick={() => setVerForo(t)} aria-label={`Foro de ${t.titulo}`}>Foro{avisosForo[t.id] ? ` (${avisosForo[t.id]})` : ""}</button> : null}
                <button className="btn chico sec" onClick={() => editar(t)}>Editar</button>
                {t.estado === "publicada" ? <button className="btn chico sec" onClick={() => archivar(t)} aria-label={`${t.archivada ? "Restaurar" : "Archivar"} ${t.titulo}`}>{t.archivada ? "Restaurar" : "Archivar"}</button> : null}
                {t.estado === "borrador" ? <button className="btn chico" onClick={() => publicar(t)}>Publicar</button> : null}
                <button className="btn chico sec" onClick={() => eliminar(t)}>Eliminar</button>
              </span>
            </div>
          ))}
        </>
      ) : (
        <form onSubmit={(e: FormEvent) => e.preventDefault()} noValidate>
          <h2>{f.id ? "Editar tarea" : "Nueva tarea"}</h2>
          {f.conEntregas ? <Aviso tipo="info">Esta tarea ya tiene entregas: solo se pueden cambiar el título, la consigna y la fecha límite. Lo demás queda fijo para no perder lo que ya entregaron y se corrigió.</Aviso>
            : f.publicada ? <Aviso tipo="info">Esta tarea ya está publicada. Si cambiás el título, la consigna o la fecha, los estudiantes reciben un aviso.</Aviso> : null}
          <Campo etiqueta="Título" valor={f.titulo} onCambio={(v) => set({ titulo: v })} max={80} />
          <label className="campo"><span>Consigna</span>
            <textarea className="entrada" rows={4} maxLength={4000} value={f.consigna} onChange={(e) => set({ consigna: e.target.value })} />
          </label>
          <div className="fila">
            <label className="campo"><span>Fecha límite</span>
              <input className="entrada" type="date" value={f.fecha} onChange={(e) => set({ fecha: e.target.value })} /></label>
            <label className="campo"><span>Bimestre</span>
              <select className="entrada corta" disabled={!!f.conEntregas} value={f.bimestre} onChange={(e) => set({ bimestre: e.target.value })}>{[1, 2, 3, 4].map((b) => <option key={b}>{b}</option>)}</select></label>
            <label className="campo"><span>Duración</span>
              <select className="entrada corta" disabled={!!f.conEntregas} value={f.duracion} onChange={(e) => set({ duracion: e.target.value })}>{["semanal", "mensual", "bimestral"].map((b) => <option key={b}>{b}</option>)}</select></label>
            <label className="campo"><span>XP</span>
              <select className="entrada corta" disabled={!!f.conEntregas} value={f.xp} onChange={(e) => set({ xp: e.target.value })}>{XP.map((b) => <option key={b}>{b}</option>)}</select></label>
          </div>
          <label className="check"><input type="checkbox" disabled={!!f.conEntregas} checked={f.conNota} onChange={(e) => set({ conNota: e.target.checked })} /> Lleva nota</label>
          <label className="check"><input type="checkbox" disabled={!!f.conEntregas} checked={f.obligatoria} onChange={(e) => set({ obligatoria: e.target.checked })} /> Es obligatoria</label>

          <h2>Checklist <small className="suave">(opcional, hasta 20)</small></h2>
          {f.items.map((it, i) => (
            <div className="fila" key={i}>
              <input className="entrada" disabled={!!f.conEntregas} value={it} maxLength={120} aria-label={`Ítem ${i + 1}`} onChange={(e) => set({ items: f.items.map((x, j) => (j === i ? e.target.value : x)) })} />
              {f.conEntregas ? null : <button type="button" className="btn chico sec" onClick={() => set({ items: f.items.filter((_, j) => j !== i) })} aria-label={`Quitar ítem ${i + 1}`}>Quitar</button>}
            </div>
          ))}
          {f.items.length < 20 && !f.conEntregas ? <button type="button" className="btn chico sec" onClick={() => set({ items: [...f.items, ""] })}>Agregar ítem</button> : null}

          <h2>Rúbrica <small className="suave">(opcional, hasta 10 criterios; los pesos suman 100)</small></h2>
          {f.criterios.map((c, i) => (
            <div className="fila" key={i}>
              <input className="entrada" disabled={!!f.conEntregas} value={c.nombre} maxLength={60} placeholder="Criterio" aria-label={`Criterio ${i + 1}`} onChange={(e) => set({ criterios: f.criterios.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)) })} />
              <input className="entrada corta" disabled={!!f.conEntregas} value={c.peso} inputMode="numeric" maxLength={3} placeholder="Peso" aria-label={`Peso del criterio ${i + 1}`} style={{ width: 70 }}
                onChange={(e) => set({ criterios: f.criterios.map((x, j) => (j === i ? { ...x, peso: e.target.value.replace(/\D/g, "") } : x)) })} />
              {f.conEntregas ? null : <button type="button" className="btn chico sec" onClick={() => set({ criterios: f.criterios.filter((_, j) => j !== i) })} aria-label={`Quitar criterio ${i + 1}`}>Quitar</button>}
            </div>
          ))}
          {f.criterios.length < 10 && !f.conEntregas ? <button type="button" className="btn chico sec" onClick={() => set({ criterios: [...f.criterios, { nombre: "", peso: "", descripcion: "" }] })}>Agregar criterio</button> : null}
          {f.criterios.length > 0 ? <p className={total === 100 ? "suave" : "err"} role="status">Suma de pesos: {total} de 100</p> : null}

          {f.publicada ? (
            <button type="button" className="btn" disabled={ocupado} onClick={() => guardar(false)}>{ocupado ? "Un momento…" : "Guardar cambios"}</button>
          ) : (
            <>
              <button type="button" className="btn" disabled={ocupado} onClick={() => guardar(true)}>{ocupado ? "Un momento…" : "Guardar y publicar"}</button>
              <button type="button" className="btn sec" disabled={ocupado} onClick={() => guardar(false)}>Guardar como borrador</button>
            </>
          )}
          <button type="button" className="btn sec" disabled={ocupado} onClick={() => { setF(null); setMsg(null); }}>Cancelar</button>
        </form>
      )}
    </Marco>
  );
}

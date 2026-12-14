import { useCallback, useEffect, useState } from "react";
import { ETIQUETA, estadoDe, fechaCorta, vencida, type EstadoTarea } from "../lib/entregas";
import { supabase } from "../lib/supabase";
import { Aviso, Marco } from "./Marco";
import { TareaDetalle } from "./TareaDetalle";

type Materia = { id: string; nombre: string; color: string };
type Tarea = { id: string; materia_id: string; titulo: string; fecha_limite: string | null; xp: number; bimestre: number; con_nota: boolean; obligatoria: boolean };
type Entrega = { tarea_id: string; estado: string; nota: number | null };
type Filtro = "todas" | EstadoTarea;
const FILTROS: [Filtro, string][] = [["todas", "Todas"], ["pendiente", "Pendientes"], ["a_corregir", "A corregir"], ["entregada", "Entregadas"], ["completa", "Completas"]];

export function Tareas({ onVolver }: { onVolver(): void }) {
  const [materias, setMaterias] = useState<Materia[]>([]);
  const [tareas, setTareas] = useState<Tarea[]>([]);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);

  const cargar = useCallback(async () => {
    const [m, t, e] = await Promise.all([
      supabase!.from("materias").select("id,nombre,color").order("nombre"),
      supabase!.from("tareas").select("id,materia_id,titulo,fecha_limite,xp,bimestre,con_nota,obligatoria").order("fecha_limite"),
      supabase!.from("tarea_entregas").select("tarea_id,estado,nota"),
    ]);
    setCargando(false);
    if (m.error || t.error || e.error) return setError(true);
    setError(false);
    setMaterias((m.data ?? []) as Materia[]); setTareas((t.data ?? []) as Tarea[]); setEntregas((e.data ?? []) as Entrega[]);
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  if (abierta) return <TareaDetalle id={abierta} onVolver={() => { setAbierta(null); void cargar(); }} />;

  const entregaDe = (id: string) => entregas.find((x) => x.tarea_id === id);
  const lista = tareas.filter((t) => filtro === "todas" || estadoDe(entregaDe(t.id)) === filtro);
  const cuenta = (f: Filtro) => (f === "todas" ? tareas.length : tareas.filter((t) => estadoDe(entregaDe(t.id)) === f).length);

  return (
    <Marco titulo="Mis tareas">
      <button className="btn chico sec" onClick={onVolver}>← Volver al inicio</button>
      {error ? <Aviso tipo="error">No se pudieron cargar las tareas. Probá de nuevo en un rato.</Aviso> : null}
      <div className="filtros" role="group" aria-label="Filtrar por estado">
        {FILTROS.map(([f, nombre]) => (
          <button key={f} className={`filtro${filtro === f ? " on" : ""}`} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{nombre} ({cuenta(f)})</button>
        ))}
      </div>
      {cargando ? <p className="suave">Cargando…</p> : lista.length === 0 ? (
        <p className="suave">{tareas.length === 0 ? "Todavía no hay tareas publicadas en tu curso." : "No hay tareas en este estado."}</p>
      ) : lista.map((t) => {
        const mat = materias.find((m) => m.id === t.materia_id);
        const est = estadoDe(entregaDe(t.id));
        const nota = entregaDe(t.id)?.nota;
        return (
          <button className="tarea" key={t.id} onClick={() => setAbierta(t.id)}>
            <span className="tarea-t"><b>{t.titulo}</b> <em className={`chip ${est}`}>{ETIQUETA[est]}</em></span>
            <span className="tarea-d">
              {mat ? <span className={`mat etq ${mat.color}`}>{mat.nombre}</span> : null}{" "}
              <small className="suave">
                {t.bimestre}.º bimestre · vence {fechaCorta(t.fecha_limite)}{vencida(t.fecha_limite, est) ? " (vencida)" : ""} · {t.xp} XP
                {t.obligatoria ? "" : " · opcional"}{est === "completa" && nota != null ? ` · nota ${nota}` : ""}
              </small>
            </span>
          </button>
        );
      })}
    </Marco>
  );
}

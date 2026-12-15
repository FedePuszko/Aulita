import { describe, expect, it } from "vitest";
import { agruparRecursos, avance, errorRecurso, errorSubtema, errorUnidad, esUrlSegura, estadoUnidad, nombreCategoria, ordenarUnidades, progresoTareas, puedeAutoevaluar, resumenAutoevaluacion, textoNivel } from "./recorrido";

const hoy = "2026-12-14";
describe("estado de una unidad", () => {
  it("terminada cuando la fecha de fin ya llegó (incluido hoy)", () => {
    expect(estadoUnidad({ fecha_inicio: "2026-10-01", fecha_fin: "2026-11-30" }, hoy)).toBe("terminada");
    expect(estadoUnidad({ fecha_inicio: "2026-10-01", fecha_fin: hoy }, hoy)).toBe("terminada");
    expect(estadoUnidad({ fecha_inicio: null, fecha_fin: "2026-11-30" }, hoy)).toBe("terminada");
  });
  it("en curso, próxima y sin fecha", () => {
    expect(estadoUnidad({ fecha_inicio: "2026-12-01", fecha_fin: "2026-12-20" }, hoy)).toBe("en_curso");
    expect(estadoUnidad({ fecha_inicio: "2026-12-01", fecha_fin: null }, hoy)).toBe("en_curso");
    expect(estadoUnidad({ fecha_inicio: "2026-12-15", fecha_fin: "2026-12-20" }, hoy)).toBe("proxima");
    expect(estadoUnidad({ fecha_inicio: null, fecha_fin: null }, hoy)).toBe("sin_fecha");
  });
  it("solo se autoevalúa una unidad terminada", () => {
    expect(puedeAutoevaluar({ fecha_inicio: "2026-12-01", fecha_fin: "2026-12-20" }, hoy)).toBe(false);
    expect(puedeAutoevaluar({ fecha_inicio: "2026-12-01", fecha_fin: "2026-12-13" }, hoy)).toBe(true);
    expect(puedeAutoevaluar({ fecha_inicio: null, fecha_fin: null }, hoy)).toBe(false);
  });
  it("ordena por inicio y deja las sin fecha al final, sin tocar la lista original", () => {
    const l = [{ id: "c", orden: 1, nombre: "C", fecha_inicio: null, fecha_fin: null }, { id: "b", orden: 2, nombre: "B", fecha_inicio: "2026-05-01", fecha_fin: null }, { id: "a", orden: 1, nombre: "A", fecha_inicio: "2026-03-01", fecha_fin: null }];
    expect(ordenarUnidades(l).map((x) => x.id)).toEqual(["a", "b", "c"]); expect(l[0].id).toBe("c");
  });
  it("avance del recorrido", () => {
    expect(avance([{ fecha_inicio: null, fecha_fin: "2026-11-01" }, { fecha_inicio: "2026-12-01", fecha_fin: "2026-12-30" }, { fecha_inicio: null, fecha_fin: null }], hoy)).toEqual({ terminadas: 1, total: 3, porcentaje: 33 });
    expect(avance([], hoy)).toEqual({ terminadas: 0, total: 0, porcentaje: 0 });
  });
  it("textos de nivel", () => { expect(textoNivel(1)).toBe("No lo entendí"); expect(textoNivel(5)).toBe("Lo domino"); expect(textoNivel(9)).toBe(""); });
});

describe("validaciones", () => {
  it("unidad", () => {
    expect(errorUnidad("", "", "")).toMatch(/nombre/); expect(errorUnidad("x".repeat(81), "", "")).toMatch(/largo/);
    expect(errorUnidad("U", "2026-13-01", "")).toMatch(/inicio/); expect(errorUnidad("U", "", "2026-02-30")).toMatch(/fin/);
    expect(errorUnidad("U", "2026-05-02", "2026-05-01")).toMatch(/anterior/); expect(errorUnidad("U", "2026-05-01", "2026-05-01")).toBeNull(); expect(errorUnidad("U", "", "")).toBeNull();
  });
  it("subtema", () => { expect(errorSubtema(" ")).toMatch(/subtema/); expect(errorSubtema("x".repeat(101))).toMatch(/largo/); expect(errorSubtema("Bucles")).toBeNull(); });
  it("enlaces: solo https sin espacios", () => {
    expect(esUrlSegura("https://developer.mozilla.org/es/")).toBe(true);
    for (const u of ["http://a.com", "javascript:alert(1)", "https://a b.com", "", null, undefined, "ftp://a.com", "//a.com", "https://" + "x".repeat(300)]) expect(esUrlSegura(u as string)).toBe(false);
  });
  it("recurso", () => {
    expect(errorRecurso("", "", "")).toMatch(/título/); expect(errorRecurso("x".repeat(81), "", "")).toMatch(/largo/);
    expect(errorRecurso("t", "x".repeat(301), "")).toMatch(/descripción/); expect(errorRecurso("t", "", "http://a.com")).toMatch(/https/);
    expect(errorRecurso("t", "", "")).toBeNull(); expect(errorRecurso("t", "d", " https://a.com ")).toBeNull();
  });
});

describe("recursos por categoría", () => {
  it("agrupa en el orden fijo y omite las vacías", () => {
    const g = agruparRecursos([{ categoria: "sitio", n: 1 }, { categoria: "material_docente", n: 2 }, { categoria: "sitio", n: 3 }, { categoria: "rara", n: 4 }]);
    expect(g.map((x) => x.id)).toEqual(["material_docente", "sitio"]); expect(g[1].items).toHaveLength(2);
  });
  it("nombre de la categoría con valor por defecto", () => { expect(nombreCategoria("herramienta")).toBe("Herramientas digitales"); expect(nombreCategoria("zzz")).toBe("Otros"); });
});

describe("vista del docente", () => {
  const subtemas = [{ id: "s1", unidad_id: "u1" }, { id: "s2", unidad_id: "u1" }, { id: "s3", unidad_id: "u2" }];
  const aut = [{ unidad_id: "u1", estudiante_id: "e1", nivel: 4 }, { unidad_id: "u1", estudiante_id: "e2", nivel: 3 }, { unidad_id: "u2", estudiante_id: "e1", nivel: 1 }];
  const rep = [{ subtema_id: "s1", estudiante_id: "e1" }, { subtema_id: "s1", estudiante_id: "e2" }, { subtema_id: "s3", estudiante_id: "e1" }];
  it("promedio, respuestas y quién repasa cada subtema de la unidad", () => {
    const r = resumenAutoevaluacion("u1", subtemas, aut, rep);
    expect(r.respondieron).toBe(2); expect(r.promedio).toBe(3.5);
    expect(r.porSubtema).toEqual([{ subtema_id: "s1", estudiantes: ["e1", "e2"] }, { subtema_id: "s2", estudiantes: [] }]);
  });
  it("sin respuestas no hay promedio", () => { expect(resumenAutoevaluacion("u9", subtemas, aut, rep)).toEqual({ respondieron: 0, promedio: null, porSubtema: [] }); });
  it("progreso de tareas: solo publicadas y no archivadas", () => {
    const t = [{ id: "a", estado: "publicada" }, { id: "b", estado: "publicada" }, { id: "c", estado: "publicada" }, { id: "d", estado: "borrador" }, { id: "e", estado: "publicada", archivada: true }];
    const e = [{ tarea_id: "a", estudiante_id: "x", estado: "completa" }, { tarea_id: "b", estudiante_id: "x", estado: "entregada" }, { tarea_id: "e", estudiante_id: "x", estado: "completa" }, { tarea_id: "a", estudiante_id: "y", estado: "completa" }];
    expect(progresoTareas(t, e, "x")).toEqual({ total: 3, completas: 1, entregadas: 1, aCorregir: 0, pendientes: 1, porcentaje: 33 });
    expect(progresoTareas([], [], "x").porcentaje).toBeNull();
  });
});

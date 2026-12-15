import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setSystemTime(new Date(2026, 11, 14, 10, 0)); // lunes 14/12/2026

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorLectura: string | null = null;
let errorRpc: { message: string } | null = null;
let promedio: number | null = 80;
const rpcs: [string, Record<string, unknown>][] = [];

vi.mock("../lib/supabase", () => {
  function consulta(tabla: string) {
    const filtros: [string, unknown][] = [];
    const filas = () => (datos[tabla] ?? []).filter((r) => filtros.every(([c, v]) => !(c in r) || r[c] === v));
    const error = () => (errorLectura === tabla ? { message: "x" } : null);
    const q = {
      then: (ok: (x: unknown) => unknown, ko: (x: unknown) => unknown) => Promise.resolve({ data: filas(), error: error() }).then(ok, ko),
      eq: (c: string, v: unknown) => { filtros.push([c, v]); return q; },
      order: () => q,
      maybeSingle: async () => ({ data: filas()[0] ?? null, error: error() }),
    };
    return q;
  }
  return {
    URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
    supabase: {
      from: (t: string) => ({ select: () => consulta(t) }),
      rpc: async (n: string, a: Record<string, unknown>) => {
        rpcs.push([n, a]);
        if (n === "promedio_asistencia_curso") return { data: promedio, error: null };
        if (errorRpc) return { data: null, error: errorRpc };
        if (n === "marcar_asistencia") {
          const f = datos.asistencias.filter((x) => !(x.estudiante_id === a.p_estudiante));
          datos.asistencias = [...f, { materia_id: a.p_materia, estudiante_id: a.p_estudiante, fecha: a.p_fecha, estado: a.p_estado }];
        }
        if (n === "borrar_asistencia") datos.asistencias = datos.asistencias.filter((x) => x.estudiante_id !== a.p_estudiante);
        if (n === "quitar_dia_sin_clase") datos.dias_sin_clase = datos.dias_sin_clase.filter((x) => x.fecha !== a.p_fecha);
        return { data: null, error: null };
      },
    },
  };
});

import { Asistencia } from "./Asistencia";
import { Calendario } from "./Calendario";
import { DocenteAsistencia } from "./DocenteAsistencia";
import { DocenteDiasSinClase } from "./DocenteDiasSinClase";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, t: string | RegExp) => [...el.querySelectorAll("button")].find((b) => (typeof t === "string" ? b.textContent?.trim() === t : t.test(b.textContent ?? "")))!;
const porLabel = <T extends Element>(el: HTMLElement, l: string) => el.querySelector<T>(`[aria-label="${l}"]`)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = porLabel<HTMLInputElement>(el, label);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true }));
});
const periodo = (el: HTMLElement) => porLabel(el, "Período mostrado").textContent;

beforeEach(() => {
  rpcs.length = 0; errorLectura = null; errorRpc = null; promedio = 80; document.body.innerHTML = "";
  datos = {
    materias: [{ id: "m1", curso_id: "c1", nombre: "Programación", color: "lila" }, { id: "m2", curso_id: "c1", nombre: "Electrónica", color: "menta" }],
    tareas: [{ titulo: "TP Herencia", fecha_limite: "2026-12-18", materia_id: "m1" }],
    dias_sin_clase: [{ curso_id: "c1", fecha: "2026-12-18", motivo: "Paro" }],
    asistencias: [
      { materia_id: "m1", estudiante_id: "u1", fecha: "2026-11-02", estado: "P" }, { materia_id: "m1", estudiante_id: "u1", fecha: "2026-11-03", estado: "A" },
      { materia_id: "m1", estudiante_id: "u1", fecha: "2026-10-05", estado: "A" }, { materia_id: "m2", estudiante_id: "u1", fecha: "2026-12-10", estado: "T" },
    ],
    avisos_asistencia: [{ materia_id: "m1", estudiante_id: "u1", fecha: "2026-12-16", tipo: "falta" }],
    estudiantes: [{ id: "u1", curso_id: "c1", apodo: "luna", estado: "aprobado" }, { id: "u2", curso_id: "c1", apodo: "sol", estado: "aprobado" }, { id: "u3", curso_id: "c1", apodo: "nuevo", estado: "pendiente" }],
  };
});

describe("calendario del estudiante", () => {
  it("abre en el mes actual y marca los días con eventos", async () => {
    const el = await montar(<Calendario onVolver={() => {}} />);
    expect(periodo(el)).toBe("diciembre de 2026");
    expect(porLabel(el, "viernes 18 de diciembre, 2 eventos")).toBeTruthy(); // tarea + sin clase
    expect(porLabel(el, "miércoles 16 de diciembre, 1 evento")).toBeTruthy(); // aviso
    expect(el.querySelectorAll(".dia.hoy")).toHaveLength(1); expect(el.querySelector(".dia.sin_clase")!.getAttribute("aria-label")).toContain("18 de diciembre");
  });
  it("tocar un día abre el detalle del día", async () => {
    const el = await montar(<Calendario onVolver={() => {}} />);
    await clic(porLabel(el, "viernes 18 de diciembre, 2 eventos"));
    expect(periodo(el)).toBe("viernes 18 de diciembre");
    expect(el.textContent).toContain("Sin clases"); expect(el.textContent).toContain("Paro"); expect(el.textContent).toContain("Entrega: TP Herencia"); expect(el.textContent).toContain("Programación");
  });
  it("vista semana: siete días con sus eventos", async () => {
    const el = await montar(<Calendario onVolver={() => {}} />);
    await clic(boton(el, "Semana"));
    expect(periodo(el)).toBe("Semana del 14/12 al 20/12"); expect(el.querySelectorAll(".curso")).toHaveLength(7); expect(el.textContent).toContain("lunes 14 de diciembre · hoy");
    expect(el.textContent).toContain("Avisaste que faltás");
  });
  it("navega entre períodos y vuelve a hoy", async () => {
    const el = await montar(<Calendario onVolver={() => {}} />);
    await clic(porLabel(el, "Siguiente")); expect(periodo(el)).toBe("enero de 2027");
    await clic(porLabel(el, "Anterior")); await clic(porLabel(el, "Anterior")); expect(periodo(el)).toBe("noviembre de 2026");
    await clic(boton(el, "Hoy")); expect(periodo(el)).toBe("diciembre de 2026");
    await clic(boton(el, "Día")); await clic(porLabel(el, "Siguiente")); expect(periodo(el)).toBe("martes 15 de diciembre");
    await clic(boton(el, "Semana")); await clic(porLabel(el, "Anterior")); expect(periodo(el)).toBe("Semana del 07/12 al 13/12");
  });
  it("vista bimestre: solo días con eventos del 4.º bimestre y cambia de bimestre", async () => {
    const el = await montar(<Calendario onVolver={() => {}} />);
    await clic(boton(el, "Bimestre"));
    expect(periodo(el)).toBe("4.º bimestre de 2026");
    expect(el.textContent).toContain("jueves 10 de diciembre"); expect(el.textContent).toContain("lunes 5 de octubre");
    expect(el.textContent).toContain("lunes 2 de noviembre");
    await clic(porLabel(el, "Anterior")); expect(periodo(el)).toBe("3.º bimestre de 2026"); expect(el.textContent).toContain("Sin eventos en este bimestre");
  });
  it("si falla la carga avisa", async () => {
    errorLectura = "asistencias";
    expect((await montar(<Calendario onVolver={() => {}} />)).textContent).toContain("No se pudo cargar el calendario");
  });
});

describe("asistencia del estudiante", () => {
  it("resume el bimestre de cada materia con su porcentaje y el promedio del curso", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    expect(porLabel(el, "Asistencia en Programación").textContent).toBe("33,3 %"); // 1 presente y 2 ausentes en oct-dic
    expect(porLabel(el, "Detalle de Programación").textContent).toBe("Presente 1 · Tarde 0 · Ausente 2 · Justificada 0");
    expect(porLabel(el, "Detalle de Electrónica").textContent).toContain("Tarde 1");
    expect(porLabel(el, "Asistencia en Electrónica").textContent).toBe("100 %");
    expect(porLabel(el, "Promedio del curso en Electrónica").textContent).toContain("80 %");
    expect(rpcs.filter((r) => r[0] === "promedio_asistencia_curso")[0][1]).toMatchObject({ p_desde: "2026-10-01", p_hasta: "2026-12-31" });
  });
  it("cambia de bimestre y sin promedio muestra guion", async () => {
    promedio = null;
    const el = await montar(<Asistencia onVolver={() => {}} />);
    await clic(boton(el, "3.º")); expect(porLabel(el, "Detalle de Programación").textContent).toContain("Presente 0");
    expect(porLabel(el, "Promedio del curso en Programación").textContent).toContain("—");
  });
  it("da el aviso solo después de confirmar", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    await escribir(el, "Día del aviso", "2026-12-17"); await clic(porLabel(el, "Voy a llegar tarde"));
    await clic(boton(el, "Dar aviso"));
    expect(rpcs.filter((r) => r[0] === "avisar_asistencia")).toHaveLength(0); expect(el.textContent).toContain("llegás tarde a Programación"); expect(el.textContent).toContain("jueves 17 de diciembre");
    await clic(boton(el, "Confirmar aviso"));
    expect(rpcs.filter((r) => r[0] === "avisar_asistencia")).toEqual([["avisar_asistencia", { p_materia: "m1", p_fecha: "2026-12-17", p_tipo: "tarde" }]]);
    expect(el.textContent).toContain("Aviso enviado");
  });
  it("volver en la confirmación no envía nada", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    await clic(boton(el, "Dar aviso")); await clic(boton(el, "Volver")); expect(rpcs.filter((r) => r[0] === "avisar_asistencia")).toHaveLength(0);
    expect(boton(el, "Dar aviso")).toBeTruthy();
  });
  it("no deja avisar un día pasado ni a más de 14 días", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    await escribir(el, "Día del aviso", "2026-12-13"); await clic(boton(el, "Dar aviso")); expect(el.textContent).toContain("ya pasó");
    await escribir(el, "Día del aviso", "2026-12-29"); await clic(boton(el, "Dar aviso")); expect(el.textContent).toContain("14 días");
    expect(rpcs.filter((r) => r[0] === "avisar_asistencia")).toHaveLength(0);
  });
  it("explica los rechazos de la base sin detalles técnicos", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    await clic(boton(el, "Dar aviso")); errorRpc = { message: "Ese día no hay clase" }; await clic(boton(el, "Confirmar aviso")); expect(el.textContent).toContain("Ese día no hay clase.");
    await clic(boton(el, "Dar aviso")); errorRpc = { message: "relation x SQLSTATE 42P01" }; await clic(boton(el, "Confirmar aviso"));
    expect(el.textContent).toContain("No se pudo dar el aviso"); expect(el.textContent).not.toContain("SQLSTATE");
  });
  it("lista los avisos próximos y permite cancelarlos", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    expect(el.textContent).toContain("Faltás · Programación · miércoles 16 de diciembre");
    await clic(boton(el, "Cancelar"));
    expect(rpcs.filter((r) => r[0] === "cancelar_aviso_asistencia")).toEqual([["cancelar_aviso_asistencia", { p_materia: "m1", p_fecha: "2026-12-16" }]]);
  });
  it("muestra las últimas marcas", async () => {
    const el = await montar(<Asistencia onVolver={() => {}} />);
    expect(el.textContent).toContain("jueves 10 de diciembre · Electrónica · Tarde");
  });
});

describe("asistencia del docente", () => {
  const materia = { id: "m1", nombre: "Programación", color: "lila", curso: "4.º A" };
  beforeEach(() => { datos.asistencias = [{ materia_id: "m1", estudiante_id: "u2", fecha: "2026-12-14", estado: "A" }]; datos.avisos_asistencia = [{ materia_id: "m1", estudiante_id: "u1", fecha: "2026-12-14", tipo: "tarde" }, { materia_id: "m1", estudiante_id: "u2", fecha: "2026-12-16", tipo: "falta" }]; datos.dias_sin_clase = []; });
  it("lista solo estudiantes aprobados, con la marca del día y los avisos", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    expect(el.textContent).toContain("luna"); expect(el.textContent).toContain("sol"); expect(el.textContent).not.toContain("nuevo");
    expect(porLabel(el, "Marcar sol Ausente").getAttribute("aria-pressed")).toBe("true"); expect(porLabel(el, "Marcar luna Presente").getAttribute("aria-pressed")).toBe("false");
    expect(el.textContent).toContain("Avisó: llega tarde"); expect(el.textContent).toContain("16/12 · sol · falta");
  });
  it("marca con un toque, con el día y la materia correctos, y se refleja", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    await clic(porLabel(el, "Marcar luna Tarde"));
    expect(rpcs).toEqual([["marcar_asistencia", { p_materia: "m1", p_estudiante: "u1", p_fecha: "2026-12-14", p_estado: "T" }]]);
    expect(porLabel(el, "Marcar luna Tarde").getAttribute("aria-pressed")).toBe("true");
  });
  it("corregir y borrar una marca", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    await clic(porLabel(el, "Marcar sol Justificada")); expect(porLabel(el, "Marcar sol Justificada").getAttribute("aria-pressed")).toBe("true");
    await clic(porLabel(el, "Borrar la marca de sol")); expect(rpcs.at(-1)).toEqual(["borrar_asistencia", { p_materia: "m1", p_estudiante: "u2", p_fecha: "2026-12-14" }]);
    expect(el.querySelector('[aria-label="Borrar la marca de sol"]')).toBeNull();
  });
  it("marcar presentes solo a quienes faltan marcar", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    await clic(boton(el, /Marcar presentes/));
    expect(rpcs).toEqual([["marcar_asistencia", { p_materia: "m1", p_estudiante: "u1", p_fecha: "2026-12-14", p_estado: "P" }]]);
    expect(el.textContent).toContain("1 marcado como presente");
    await clic(boton(el, /Marcar presentes/)); expect(el.textContent).toContain("Ya están todos marcados");
  });
  it("no deja marcar el futuro: el día elegido no puede pasar de hoy", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    expect(porLabel<HTMLInputElement>(el, "Día de la asistencia").max).toBe("2026-12-14");
    await escribir(el, "Día de la asistencia", "2026-12-15");
    expect((porLabel(el, "Marcar luna Presente") as HTMLButtonElement).disabled).toBe(true);
    await clic(porLabel(el, "Marcar luna Presente")); expect(rpcs).toEqual([]);
  });
  it("un día sin clase bloquea las marcas y dice el motivo", async () => {
    datos.dias_sin_clase = [{ curso_id: "c1", fecha: "2026-12-14", motivo: "Jornada institucional" }];
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    expect(el.textContent).toContain("Ese día no hay clase: Jornada institucional"); expect((porLabel(el, "Marcar luna Presente") as HTMLButtonElement).disabled).toBe(true);
    expect((boton(el, /Marcar presentes/) as HTMLButtonElement).disabled).toBe(true);
  });
  it("si la base rechaza lo explica y si falla la carga avisa", async () => {
    const el = await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />);
    errorRpc = { message: "Sin permiso" }; await clic(porLabel(el, "Marcar luna Presente")); expect(el.textContent).toContain("No tenés permiso");
    errorRpc = { message: "boom SQLSTATE" }; await clic(porLabel(el, "Marcar luna Presente")); expect(el.textContent).toContain("No se pudo guardar"); expect(el.textContent).not.toContain("SQLSTATE");
    document.body.innerHTML = ""; errorLectura = "estudiantes";
    expect((await montar(<DocenteAsistencia materia={materia} onVolver={() => {}} />)).textContent).toContain("No se pudo cargar la asistencia");
  });
});

describe("días sin clase del docente", () => {
  const curso = { id: "c1", nombre: "4.º A" };
  it("lista los días y agrega uno nuevo con su motivo recortado", async () => {
    const el = await montar(<DocenteDiasSinClase curso={curso} onVolver={() => {}} />);
    expect(el.textContent).toContain("viernes 18 de diciembre"); expect(el.textContent).toContain("Paro");
    await escribir(el, "Día sin clase", "2026-12-24"); await escribir(el, "Motivo del día sin clase", "  Nochebuena ");
    await clic(boton(el, "Agregar día sin clase"));
    expect(rpcs).toEqual([["marcar_dia_sin_clase", { p_curso: "c1", p_fecha: "2026-12-24", p_motivo: "Nochebuena" }]]);
    expect(el.textContent).toContain("Día sin clase guardado");
  });
  it("pide día y motivo", async () => {
    const el = await montar(<DocenteDiasSinClase curso={curso} onVolver={() => {}} />);
    await clic(boton(el, "Agregar día sin clase")); expect(el.textContent).toContain("Elegí un día");
    await escribir(el, "Día sin clase", "2026-12-24"); await clic(boton(el, "Agregar día sin clase")); expect(el.textContent).toContain("Escribí el motivo");
    expect(rpcs).toEqual([]);
  });
  it("quita un día solo si confirma", async () => {
    const el = await montar(<DocenteDiasSinClase curso={curso} onVolver={() => {}} />);
    vi.stubGlobal("confirm", () => false); await clic(boton(el, "Quitar")); expect(rpcs).toEqual([]);
    vi.stubGlobal("confirm", () => true); await clic(boton(el, "Quitar"));
    expect(rpcs).toEqual([["quitar_dia_sin_clase", { p_curso: "c1", p_fecha: "2026-12-18" }]]); expect(el.textContent).toContain("Todavía no hay días sin clase");
  });
  it("si no es el dueño lo explica; otros errores sin detalles", async () => {
    const el = await montar(<DocenteDiasSinClase curso={curso} onVolver={() => {}} />);
    await escribir(el, "Día sin clase", "2026-12-24"); await escribir(el, "Motivo del día sin clase", "x");
    errorRpc = { message: "Sin permiso" }; await clic(boton(el, "Agregar día sin clase")); expect(el.textContent).toContain("Solo el docente dueño");
    errorRpc = { message: "duplicate SQLSTATE" }; await clic(boton(el, "Agregar día sin clase")); expect(el.textContent).not.toContain("SQLSTATE"); expect(el.textContent).toContain("No se pudo guardar");
  });
});

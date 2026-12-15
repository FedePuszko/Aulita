import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorLectura: string | null = null;
const rpcs: [string, Record<string, unknown>][] = [];
let errorRpc: { message: string } | null = null;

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
      rpc: async (n: string, a: Record<string, unknown>) => { rpcs.push([n, a]); return { data: null, error: errorRpc }; },
    },
  };
});

import { DocenteNotas } from "./DocenteNotas";
import { Notas } from "./Notas";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = el.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true }));
});
const txt = (el: HTMLElement, label: string) => el.querySelector(`[aria-label="${label}"]`)?.textContent ?? "";

beforeEach(() => {
  rpcs.length = 0; errorLectura = null; errorRpc = null; document.body.innerHTML = "";
  datos = {
    materias: [{ id: "m1", curso_id: "c1", nombre: "Programación", color: "lila" }, { id: "m2", curso_id: "c1", nombre: "Electrónica", color: "durazno" }],
    notas_bimestre: [
      { materia_id: "m1", estudiante_id: "u1", bimestre: 1, nota: "8", manual: false },
      { materia_id: "m1", estudiante_id: "u1", bimestre: 2, nota: "9", manual: true },
      { materia_id: "m1", estudiante_id: "u2", bimestre: 1, nota: "4", manual: false },
    ],
    estudiantes: [
      { id: "u1", curso_id: "c1", apodo: "luna", estado: "aprobado" },
      { id: "u2", curso_id: "c1", apodo: "sol", estado: "aprobado" },
      { id: "u3", curso_id: "c1", apodo: "pendiente1", estado: "pendiente" },
    ],
  };
});

describe("notas del estudiante", () => {
  it("muestra por materia los bimestres, la final y el promedio general", async () => {
    datos.notas_bimestre = datos.notas_bimestre.filter((n) => n.estudiante_id === "u1"); // lo que le deja ver la base
    const el = await montar(<Notas onVolver={() => {}} />);
    expect(txt(el, "Nota final de Programación")).toContain("8,5");
    expect(txt(el, "1.º bimestre de Programación")).toContain("8,0".replace(",0", "")); // "8"
    expect(txt(el, "2.º bimestre de Programación")).toContain("9");
    expect(txt(el, "2.º bimestre de Programación")).toContain("✎");
    expect(txt(el, "1.º bimestre de Programación")).not.toContain("✎");
    expect(txt(el, "3.º bimestre de Programación")).toContain("—");
    expect(txt(el, "Nota final de Electrónica")).toContain("—");
    expect(el.textContent).toContain("Promedio general: 8,5");
    expect(el.textContent).toContain("nota puesta por tu profe");
  });
  it("sin notas muestra guiones y no inventa promedio", async () => {
    datos.notas_bimestre = [];
    const el = await montar(<Notas onVolver={() => {}} />);
    expect(el.textContent).toContain("Promedio general: —"); expect(el.textContent).not.toContain("✎");
  });
  it("si falla la carga avisa", async () => {
    errorLectura = "notas_bimestre";
    const el = await montar(<Notas onVolver={() => {}} />);
    expect(el.textContent).toContain("No se pudieron cargar las notas");
  });
  it("el botón volver funciona", async () => {
    const volver = vi.fn(); const el = await montar(<Notas onVolver={volver} />);
    await clic([...el.querySelectorAll("button")].find((b) => /Volver/.test(b.textContent!))!); expect(volver).toHaveBeenCalled();
  });
});

describe("planilla de notas del docente", () => {
  const materia = { id: "m1", nombre: "Programación", color: "lila", curso: "4.º A" };
  it("lista solo estudiantes aprobados con sus notas, finales y marcas", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    expect(el.textContent).toContain("luna"); expect(el.textContent).toContain("sol"); expect(el.textContent).not.toContain("pendiente1");
    expect(txt(el, "Nota final de luna")).toContain("8,5"); expect(txt(el, "Nota final de sol")).toContain("4");
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Nota de luna, 2.º bimestre"]')!.value).toBe("9");
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Nota de luna, 3.º bimestre"]')!.value).toBe("");
  });
  it("guarda solo lo que cambió, con el estudiante y la materia correctos", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await escribir(el, "Nota de luna, 3.º bimestre", "7,5");
    await clic(boton(el, "Guardar las notas de luna"));
    expect(rpcs).toEqual([["poner_nota_bimestre", { p_estudiante: "u1", p_materia: "m1", p_bimestre: 3, p_nota: 7.5 }]]);
    expect(el.textContent).toContain("Notas de luna guardadas");
  });
  it("corregir una nota automática la deja fija con el nuevo valor", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await escribir(el, "Nota de luna, 1.º bimestre", "8,5");
    await clic(boton(el, "Guardar las notas de luna"));
    expect(rpcs).toEqual([["poner_nota_bimestre", { p_estudiante: "u1", p_materia: "m1", p_bimestre: 1, p_nota: 8.5 }]]);
  });
  it("vaciar una nota fija vuelve a automática (null); vaciar una automática no hace nada", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await escribir(el, "Nota de luna, 2.º bimestre", ""); await escribir(el, "Nota de luna, 1.º bimestre", "");
    await clic(boton(el, "Guardar las notas de luna"));
    expect(rpcs).toEqual([["poner_nota_bimestre", { p_estudiante: "u1", p_materia: "m1", p_bimestre: 2, p_nota: null }]]);
  });
  it("sin cambios no llama a la base", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await clic(boton(el, "Guardar las notas de luna"));
    expect(rpcs).toEqual([]); expect(el.textContent).toContain("No hay cambios");
  });
  it.each(["0", "11", "abc", "7,55"])("rechaza la nota %s sin enviarla", async (v) => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await escribir(el, "Nota de luna, 3.º bimestre", v);
    await clic(boton(el, "Guardar las notas de luna"));
    expect(rpcs).toEqual([]); expect(el.textContent).toContain("va de 1 a 10");
  });
  it("si la base rechaza, muestra un mensaje claro y sin detalles técnicos", async () => {
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    await escribir(el, "Nota de luna, 3.º bimestre", "7");
    errorRpc = { message: "Sin permiso: SQLSTATE 42501 detalle interno" };
    await clic(boton(el, "Guardar las notas de luna"));
    expect(el.textContent).toContain("Sin permiso"); expect(el.textContent).not.toContain("SQLSTATE");
    errorRpc = { message: "relation x does not exist" };
    await escribir(el, "Nota de luna, 3.º bimestre", "6");
    await clic(boton(el, "Guardar las notas de luna"));
    expect(el.textContent).toContain("No se pudo guardar la nota"); expect(el.textContent).not.toContain("relation");
  });
  it("si falla la carga lo avisa", async () => {
    errorLectura = "estudiantes";
    const el = await montar(<DocenteNotas materia={materia} onVolver={() => {}} />);
    expect(el.textContent).toContain("No se pudieron cargar las notas");
  });
});

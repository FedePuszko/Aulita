import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rpcs: [string, Record<string, unknown>][] = [];
const borrados: string[] = [];
let errorCrear: object | null = null;
let errorPublicar: { message: string } | null = null;
let tareas: object[] = [];
let detalle: object | null = null;
let items: object[] = [];
let criterios: object[] = [];

vi.mock("../lib/supabase", () => ({
  URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
  supabase: {
    from: (t: string) => ({
      select: () => ({ eq: () => ({
        order: async () => ({ data: t === "tareas" ? tareas : t === "tarea_items" ? items : criterios, error: null }),
        maybeSingle: async () => ({ data: detalle, error: null }),
      }) }),
      delete: () => ({ eq: async (_c: string, id: string) => { borrados.push(id); return { error: null }; } }),
    }),
    rpc: async (n: string, a: Record<string, unknown>) => {
      rpcs.push([n, a]);
      if (n === "editar_tarea") return { data: null, error: errorCrear };
      if (n === "crear_tarea") return { data: errorCrear ? null : "t-nueva", error: errorCrear };
      if (n === "publicar_tarea") return { data: null, error: errorPublicar };
      return { data: null, error: null };
    },
  },
}));

import { DocenteTareas, sumaPesos } from "./DocenteTareas";

const materia = { id: "m1", nombre: "Programación", color: "lila", curso: "4.º A" };
const montar = async () => {
  const el = document.createElement("div"); document.body.appendChild(el);
  await act(async () => { createRoot(el).render(<DocenteTareas materia={materia} onVolver={() => {}} />); });
  return el;
};
const boton = (el: HTMLElement, texto: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === texto)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
function escribir(input: Element, valor: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, valor);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
const campo = (el: HTMLElement, etiqueta: string) => el.querySelector(`[aria-label="${etiqueta}"]`)!;
async function llenarBasico(el: HTMLElement) {
  await clic(boton(el, "Nueva tarea"));
  await act(async () => { escribir(el.querySelector("label.campo input")!, "TP Herencia"); });
}

describe("pantalla de tareas del docente", () => {
  beforeEach(() => { rpcs.length = 0; borrados.length = 0; errorCrear = null; errorPublicar = null; document.body.innerHTML = ""; tareas = []; detalle = null; items = []; criterios = []; });

  it("lista las tareas con estado y datos, y solo los borradores se publican o eliminan", async () => {
    tareas = [
      { id: "a", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true },
      { id: "b", titulo: "TP2", estado: "borrador", fecha_limite: null, xp: 0, bimestre: 4, con_nota: false },
    ];
    const el = await montar();
    expect(el.textContent).toContain("vence 18/12/2026");
    expect(el.textContent).toContain("sin fecha");
    expect(boton(el, "Publicar")).toBeTruthy(); expect(boton(el, "Eliminar")).toBeTruthy();
    expect(el.querySelectorAll("button").length).toBe(5); // Volver, Nueva tarea, Editar, Publicar, Eliminar
  });
  it("no guarda sin título", async () => {
    const el = await montar();
    await clic(boton(el, "Nueva tarea")); await clic(boton(el, "Guardar como borrador"));
    expect(el.textContent).toContain("Escribí el título");
    expect(rpcs).toEqual([]);
  });
  it("guarda un borrador con checklist y rúbrica en un solo llamado", async () => {
    const el = await montar(); await llenarBasico(el);
    await clic(boton(el, "Agregar ítem")); await act(async () => { escribir(campo(el, "Ítem 1"), "  Clase base "); });
    await clic(boton(el, "Agregar criterio"));
    await act(async () => { escribir(campo(el, "Criterio 1"), "Funciona"); escribir(campo(el, "Peso del criterio 1"), "100"); });
    await clic(boton(el, "Guardar como borrador"));
    expect(rpcs).toHaveLength(1);
    const [n, a] = rpcs[0];
    expect(n).toBe("crear_tarea");
    expect(a).toMatchObject({ p_materia: "m1", p_titulo: "TP Herencia", p_con_nota: true, p_obligatoria: true, p_fecha: null, p_bimestre: 4, p_xp: 100, p_items: ["Clase base"],
      p_criterios: [{ nombre: "Funciona", peso: 100, descripcion: "" }] });
    expect(el.textContent).toContain("Borrador guardado");
  });
  it("para publicar exige fecha límite y que los pesos sumen 100, y no llama a la base si falta", async () => {
    const el = await montar(); await llenarBasico(el);
    await clic(boton(el, "Guardar y publicar"));
    expect(el.textContent).toContain("hace falta la fecha límite");
    await act(async () => { escribir(el.querySelector('input[type="date"]')!, "2026-12-30"); });
    await clic(boton(el, "Agregar criterio"));
    await act(async () => { escribir(campo(el, "Criterio 1"), "A"); escribir(campo(el, "Peso del criterio 1"), "40"); });
    await clic(boton(el, "Guardar y publicar"));
    expect(el.textContent).toContain("suman 40");
    expect(rpcs).toEqual([]);
  });
  it("guardar y publicar llama a crear_tarea y después a publicar_tarea", async () => {
    const el = await montar(); await llenarBasico(el);
    await act(async () => { escribir(el.querySelector('input[type="date"]')!, "2026-12-30"); });
    await clic(boton(el, "Guardar y publicar"));
    expect(rpcs.map((r) => r[0])).toEqual(["crear_tarea", "publicar_tarea"]);
    expect(rpcs[1][1]).toEqual({ p_tarea: "t-nueva" });
    expect(el.textContent).toContain("Tarea publicada");
  });
  it("si crear falla no intenta publicar y avisa; si publicar falla aclara que quedó como borrador", async () => {
    errorCrear = { message: "x" };
    let el = await montar(); await llenarBasico(el);
    await act(async () => { escribir(el.querySelector('input[type="date"]')!, "2026-12-30"); });
    await clic(boton(el, "Guardar y publicar"));
    expect(rpcs.map((r) => r[0])).toEqual(["crear_tarea"]); expect(el.textContent).toContain("No se pudo guardar");
    rpcs.length = 0; errorCrear = null; errorPublicar = { message: "error raro de postgres: relation x" }; document.body.innerHTML = "";
    el = await montar(); await llenarBasico(el);
    await act(async () => { escribir(el.querySelector('input[type="date"]')!, "2026-12-30"); });
    await clic(boton(el, "Guardar y publicar"));
    expect(el.textContent).toContain("quedó guardada como borrador");
    expect(el.textContent).not.toContain("relation x");
  });
  it("publicar un borrador de la lista y eliminarlo", async () => {
    tareas = [{ id: "b", titulo: "TP2", estado: "borrador", fecha_limite: "2026-12-30", xp: 0, bimestre: 4, con_nota: false }];
    vi.stubGlobal("confirm", () => true);
    const el = await montar();
    await clic(boton(el, "Publicar")); expect(rpcs).toEqual([["publicar_tarea", { p_tarea: "b" }]]);
    await clic(boton(el, "Eliminar")); expect(borrados).toEqual(["b"]);
  });
  it("editar un borrador abre el formulario con sus datos, y guardar llama a editar_tarea", async () => {
    tareas = [{ id: "b", titulo: "TP2", estado: "borrador", fecha_limite: "2026-12-30", xp: 50, bimestre: 3, con_nota: false }];
    detalle = { id: "b", titulo: "TP2", consigna: "Hacer algo", con_nota: false, obligatoria: true, fecha_limite: "2026-12-30", duracion: "mensual", bimestre: 3, xp: 50 };
    items = [{ texto: "Primero" }, { texto: "Segundo" }];
    criterios = [{ nombre: "Funciona", peso: 70, descripcion: "" }, { nombre: "Claro", peso: 30, descripcion: "x" }];
    const el = await montar();
    await clic(boton(el, "Editar"));
    expect(el.textContent).toContain("Editar tarea");
    expect((el.querySelector("label.campo input") as HTMLInputElement).value).toBe("TP2");
    expect((campo(el, "Ítem 2") as HTMLInputElement).value).toBe("Segundo");
    expect((campo(el, "Peso del criterio 1") as HTMLInputElement).value).toBe("70");
    expect(el.textContent).toContain("Suma de pesos: 100 de 100");
    await act(async () => { escribir(el.querySelector("label.campo input")!, "TP2 corregido"); });
    await clic(boton(el, "Guardar como borrador"));
    expect(rpcs).toHaveLength(1);
    const [n, a] = rpcs[0];
    expect(n).toBe("editar_tarea");
    expect(a).toMatchObject({ p_tarea: "b", p_titulo: "TP2 corregido", p_bimestre: 3, p_xp: 50, p_con_nota: false, p_items: ["Primero", "Segundo"] });
    expect(a).not.toHaveProperty("p_materia");
    expect(el.textContent).toContain("Borrador actualizado");
  });
  it("editar y publicar usa el id de la tarea (no crea otra)", async () => {
    tareas = [{ id: "b", titulo: "TP2", estado: "borrador", fecha_limite: "2026-12-30", xp: 0, bimestre: 4, con_nota: true }];
    detalle = { id: "b", titulo: "TP2", consigna: "", con_nota: true, obligatoria: true, fecha_limite: "2026-12-30", duracion: "semanal", bimestre: 4, xp: 0 };
    const el = await montar();
    await clic(boton(el, "Editar")); await clic(boton(el, "Guardar y publicar"));
    expect(rpcs.map((r) => r[0])).toEqual(["editar_tarea", "publicar_tarea"]);
    expect(rpcs[1][1]).toEqual({ p_tarea: "b" });
  });
  it("las tareas publicadas no tienen botón Editar", async () => {
    tareas = [{ id: "a", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true }];
    const el = await montar();
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Editar")).toBe(false);
  });
  it("si no se puede abrir la tarea muestra un error y no abre el formulario", async () => {
    tareas = [{ id: "b", titulo: "TP2", estado: "borrador", fecha_limite: null, xp: 0, bimestre: 4, con_nota: true }];
    detalle = null;
    const el = await montar();
    await clic(boton(el, "Editar"));
    expect(el.textContent).toContain("No se pudo abrir la tarea");
    expect(el.textContent).not.toContain("Editar tarea");
  });
  it("suma de pesos ignora vacíos", () => {
    expect(sumaPesos([{ nombre: "a", peso: "60", descripcion: "" }, { nombre: "b", peso: "", descripcion: "" }])).toBe(60);
  });
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rpcs: [string, Record<string, unknown>][] = [];
let errorCrear: object | null = null;
let errorPublicar: { message: string } | null = null;
let errorEliminar: { message: string } | null = null;
let entregas: object[] = [];
let tareas: object[] = [];
let detalle: object | null = null;
let items: object[] = [];
let criterios: object[] = [];

vi.mock("../lib/supabase", () => ({
  URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
  supabase: {
    from: (t: string) => ({
      select: () => ({
        then: (ok: (x: unknown) => unknown, ko: (x: unknown) => unknown) => Promise.resolve({ data: entregas, error: null }).then(ok, ko),
        eq: () => ({
        order: async () => ({ data: t === "tareas" ? tareas : t === "tarea_items" ? items : criterios, error: null }),
        maybeSingle: async () => ({ data: detalle, error: null }),
        limit: async () => ({ data: entregas, error: null }),
      }) }),
    }),
    rpc: async (n: string, a: Record<string, unknown>) => {
      rpcs.push([n, a]);
      if (n === "editar_tarea") return { data: null, error: errorCrear };
      if (n === "crear_tarea") return { data: errorCrear ? null : "t-nueva", error: errorCrear };
      if (n === "publicar_tarea") return { data: null, error: errorPublicar };
      if (n === "eliminar_tarea") return { data: null, error: errorEliminar };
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
  beforeEach(() => { rpcs.length = 0; errorCrear = null; errorPublicar = null; errorEliminar = null; entregas = []; document.body.innerHTML = ""; tareas = []; detalle = null; items = []; criterios = []; });

  it("lista las tareas con estado y datos; solo los borradores se publican, y todas se editan o eliminan", async () => {
    tareas = [
      { id: "a", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true },
      { id: "b", titulo: "TP2", estado: "borrador", fecha_limite: null, xp: 0, bimestre: 4, con_nota: false },
    ];
    const el = await montar();
    expect(el.textContent).toContain("vence 18/12/2026");
    expect(el.textContent).toContain("sin fecha");
    expect(boton(el, "Publicar")).toBeTruthy(); expect(boton(el, "Eliminar")).toBeTruthy();
    expect(el.querySelectorAll("button").length).toBe(20); // Volver, Notas, Asistencia, Recorrido, Recursos, Progreso, Logros, Nueva tarea, (Entregas, Material, Cuestionario, Foro, Editar, Archivar, Eliminar) de la publicada, (Material, Cuestionario, Editar, Publicar, Eliminar) del borrador. Antes: Nueva tarea, (Entregas, Editar, Eliminar) de la publicada, (Editar, Publicar, Eliminar) del borrador
  });
  it("las tareas publicadas tienen el botón Entregas, con las que faltan corregir; los borradores no", async () => {
    tareas = [
      { id: "a", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true },
      { id: "b", titulo: "TP2", estado: "borrador", fecha_limite: null, xp: 0, bimestre: 4, con_nota: false },
    ];
    entregas = [{ tarea_id: "a", estado: "entregada" }, { tarea_id: "a", estado: "entregada" }, { tarea_id: "a", estado: "completa" }, { tarea_id: "otra", estado: "entregada" }];
    const el = await montar();
    const botones = [...el.querySelectorAll("button")].filter((b) => b.textContent?.startsWith("Entregas"));
    expect(botones).toHaveLength(1);
    expect(botones[0].textContent).toBe("Entregas · 2 por corregir");
  });
  it("sin entregas por corregir el botón dice solo Entregas", async () => {
    tareas = [{ id: "a", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true }];
    const el = await montar();
    expect(boton(el, "Entregas")).toBeTruthy();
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
    await clic(boton(el, "Eliminar")); expect(rpcs[1]).toEqual(["eliminar_tarea", { p_tarea: "b" }]);
    expect(el.textContent).toContain("Borrador eliminado");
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
  const publicada = (extra: object = {}) => {
    tareas = [{ id: "p", titulo: "TP1", estado: "publicada", fecha_limite: "2026-12-18", xp: 150, bimestre: 4, con_nota: true }];
    detalle = { id: "p", titulo: "TP1", consigna: "Hacer", con_nota: true, obligatoria: true, fecha_limite: "2026-12-18", duracion: "semanal", bimestre: 4, xp: 150, ...extra };
    items = [{ texto: "Uno" }]; criterios = [{ nombre: "Funciona", peso: 100, descripcion: "" }];
  };
  it("una tarea publicada sin entregas se edita entera, sin botón de publicar", async () => {
    publicada();
    const el = await montar();
    await clic(boton(el, "Editar"));
    expect(el.textContent).toContain("ya está publicada");
    expect(el.textContent).not.toContain("ya tiene entregas");
    expect((campo(el, "Ítem 1") as HTMLInputElement).disabled).toBe(false);
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Guardar y publicar")).toBe(false);
    await act(async () => { escribir(el.querySelector("label.campo input")!, "TP1 corregido"); });
    await clic(boton(el, "Guardar cambios"));
    expect(rpcs.map((r) => r[0])).toEqual(["editar_tarea"]);
    expect(rpcs[0][1]).toMatchObject({ p_tarea: "p", p_titulo: "TP1 corregido", p_xp: 150, p_items: ["Uno"] });
    expect(el.textContent).toContain("Tarea actualizada");
  });
  it("con entregas bloquea checklist, rúbrica, XP, bimestre y nota; deja título, consigna y fecha", async () => {
    publicada(); entregas = [{ id: "e1" }];
    const el = await montar();
    await clic(boton(el, "Editar"));
    expect(el.textContent).toContain("ya tiene entregas");
    expect((campo(el, "Ítem 1") as HTMLInputElement).disabled).toBe(true);
    expect((campo(el, "Criterio 1") as HTMLInputElement).disabled).toBe(true);
    expect((campo(el, "Peso del criterio 1") as HTMLInputElement).disabled).toBe(true);
    expect(el.querySelectorAll("select:disabled").length).toBe(3);
    expect([...el.querySelectorAll('input[type="checkbox"]')].every((c) => (c as HTMLInputElement).disabled)).toBe(true);
    for (const x of ["Quitar ítem 1", "Quitar criterio 1", "Agregar ítem", "Agregar criterio"]) {
      expect([...el.querySelectorAll("button")].some((b) => b.textContent === x || b.getAttribute("aria-label") === x)).toBe(false);
    }
    expect((el.querySelector("label.campo input") as HTMLInputElement).disabled).toBe(false);
    expect((el.querySelector('input[type="date"]') as HTMLInputElement).disabled).toBe(false);
    await act(async () => { escribir(el.querySelector("label.campo input")!, "TP1 v2"); });
    await clic(boton(el, "Guardar cambios"));
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0][1]).toMatchObject({ p_tarea: "p", p_titulo: "TP1 v2", p_xp: 150, p_items: ["Uno"], p_criterios: [{ nombre: "Funciona", peso: 100, descripcion: "" }] });
  });
  it("una publicada no se guarda sin fecha límite", async () => {
    publicada({ fecha_limite: null });
    const el = await montar();
    await clic(boton(el, "Editar")); await clic(boton(el, "Guardar cambios"));
    expect(el.textContent).toContain("necesita su fecha límite");
    expect(rpcs).toEqual([]);
  });
  it("si la base rechaza el cambio, muestra el motivo y no dice que se guardó", async () => {
    publicada(); errorCrear = { message: "Con entregas solo se puede cambiar título, consigna y fecha límite" };
    const el = await montar();
    await clic(boton(el, "Editar")); await clic(boton(el, "Guardar cambios"));
    expect(el.textContent).toContain("Con entregas solo se puede cambiar");
    expect(el.textContent).not.toContain("Tarea actualizada");
  });
  it("eliminar una publicada pide confirmación; si nadie entregó la elimina", async () => {
    publicada();
    const textos: string[] = [];
    vi.stubGlobal("confirm", (m: string) => { textos.push(m); return textos.length > 1; });
    const el = await montar();
    await clic(boton(el, "Eliminar")); expect(rpcs).toEqual([]);
    await clic(boton(el, "Eliminar"));
    expect(textos[0]).toContain("publicada");
    expect(rpcs).toEqual([["eliminar_tarea", { p_tarea: "p" }]]);
    expect(el.textContent).toContain("Tarea eliminada");
  });
  it("eliminar una tarea con entregas muestra por qué no se puede", async () => {
    publicada(); errorEliminar = { message: "La tarea ya tiene entregas: no se puede eliminar" };
    vi.stubGlobal("confirm", () => true);
    const el = await montar();
    await clic(boton(el, "Eliminar"));
    expect(el.textContent).toContain("ya tiene entregas");
    expect(el.textContent).not.toContain("Tarea eliminada");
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

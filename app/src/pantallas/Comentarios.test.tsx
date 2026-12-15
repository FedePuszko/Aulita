import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let comentarios: Fila[] = [];
let errorLectura = false;
let errorRpc: string | null = null;
const rpcs: [string, Record<string, unknown>][] = [];

vi.mock("../lib/supabase", () => {
  function consulta() {
    const filtros: [string, unknown][] = [];
    const filas = () => comentarios.filter((r) => filtros.every(([c, v]) => r[c] === v));
    const q = {
      then: (ok: (x: unknown) => unknown, ko: (x: unknown) => unknown) => Promise.resolve({ data: filas(), error: errorLectura ? { message: "x" } : null }).then(ok, ko),
      eq: (c: string, v: unknown) => { filtros.push([c, v]); return q; },
      order: () => q,
    };
    return q;
  }
  return {
    URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
    supabase: {
      from: () => ({ select: () => consulta() }),
      rpc: async (n: string, a: Record<string, unknown>) => {
        rpcs.push([n, a]);
        if (errorRpc) return { data: null, error: { message: errorRpc } };
        if (n === "comentar_tarea") comentarios.push({ id: `n${comentarios.length}`, tarea_id: a.p_tarea, estudiante_id: a.p_estudiante ?? "u1", de: a.p_estudiante ? "profe" : "estudiante", texto: a.p_texto, creado_en: new Date(2026, 11, 14, 19, 30).toISOString() });
        if (n === "borrar_comentario") comentarios = comentarios.filter((c) => c.id !== a.p_comentario);
        return { data: null, error: null };
      },
    },
  };
});

import { Comentarios } from "./Comentarios";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, texto: string | RegExp) =>
  [...el.querySelectorAll("button")].find((b) => (typeof texto === "string" ? b.textContent?.trim() === texto : texto.test(b.textContent ?? "")))!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, valor: string) => act(async () => {
  const c = el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Nuevo comentario"]')!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(c, valor); c.dispatchEvent(new Event("input", { bubbles: true }));
});
const hora = new Date(2026, 11, 14, 19, 30).toISOString();

beforeEach(() => {
  rpcs.length = 0; errorLectura = false; errorRpc = null; document.body.innerHTML = "";
  comentarios = [
    { id: "a", tarea_id: "t1", estudiante_id: "u1", de: "estudiante", texto: "¿Puedo usar Python 3.12?", creado_en: hora },
    { id: "b", tarea_id: "t1", estudiante_id: "u1", de: "profe", texto: "Sí, sin problema.", creado_en: hora },
    { id: "c", tarea_id: "t1", estudiante_id: "u2", de: "estudiante", texto: "Hilo de otro estudiante", creado_en: hora },
    { id: "d", tarea_id: "t9", estudiante_id: "u1", de: "profe", texto: "Otra tarea", creado_en: hora },
  ];
});

describe("comentarios privados: estudiante", () => {
  it("muestra su hilo con quién escribió y cuándo, como texto", async () => {
    comentarios = comentarios.filter((c) => c.estudiante_id === "u1" && c.tarea_id === "t1"); // lo que le deja ver la base
    comentarios[0].texto = "<img src=x onerror=alert(1)>";
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    const items = [...el.querySelectorAll(".coment")];
    expect(items.map((i) => i.className)).toEqual(["coment estudiante", "coment profe"]);
    expect(items[0].textContent).toContain("Vos"); expect(items[0].textContent).toContain("14/12 19:30");
    expect(items[1].textContent).toContain("Tu profe"); expect(items[1].textContent).toContain("Sí, sin problema.");
    expect(el.querySelector(".coment img")).toBeNull();
    expect(el.textContent).toContain("Solo los ves vos y tu profe");
  });
  it("no puede borrar comentarios", async () => {
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Borrar")).toBe(false);
  });
  it("sin comentarios lo dice", async () => {
    comentarios = [];
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    expect(el.textContent).toContain("Todavía no hay comentarios");
  });
  it("envía el comentario recortado, vacía la caja y lo muestra", async () => {
    comentarios = [];
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    await escribir(el, "  Una duda sobre la consigna  ");
    await clic(boton(el, "Enviar comentario"));
    expect(rpcs).toEqual([["comentar_tarea", { p_tarea: "t1", p_texto: "Una duda sobre la consigna", p_estudiante: null }]]);
    expect(el.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("");
    expect(el.textContent).toContain("Una duda sobre la consigna");
  });
  it("no envía vacío ni de más de 300 caracteres", async () => {
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    await clic(boton(el, "Enviar comentario")); expect(el.textContent).toContain("Escribí algo");
    await escribir(el, "x".repeat(301)); await clic(boton(el, "Enviar comentario")); expect(el.textContent).toContain("muy largo");
    expect(rpcs).toEqual([]);
  });
  it("si falla el envío avisa sin detalles técnicos y conserva lo escrito", async () => {
    errorRpc = 'new row for relation "tarea_comentarios" violates check constraint';
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    await escribir(el, "Hola");
    await clic(boton(el, "Enviar comentario"));
    expect(el.textContent).toContain("No se pudo enviar el comentario"); expect(el.textContent).not.toContain("violates");
    expect(el.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Hola");
    expect((boton(el, "Enviar comentario") as HTMLButtonElement).disabled).toBe(false);
  });
  it("si no se pueden cargar muestra un error", async () => {
    errorLectura = true;
    const el = await montar(<Comentarios tareaId="t1" esProfe={false} />);
    expect(el.textContent).toContain("No se pudieron cargar los comentarios");
  });
});

describe("comentarios privados: docente", () => {
  const montarProfe = () => montar(<Comentarios tareaId="t1" estudianteId="u1" esProfe apodo="luna" />);
  it("ve solo el hilo de ese estudiante en esa tarea, con su apodo", async () => {
    const el = await montarProfe();
    const items = [...el.querySelectorAll(".coment")];
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("luna"); expect(items[1].textContent).toContain("Vos");
    expect(el.textContent).not.toContain("Hilo de otro estudiante"); expect(el.textContent).not.toContain("Otra tarea");
    expect(el.textContent).toContain("Solo los ven luna y los docentes de la materia");
  });
  it("responde indicando a qué estudiante", async () => {
    const el = await montarProfe();
    await escribir(el, "Revisá el punto 2");
    await clic(boton(el, "Enviar comentario"));
    expect(rpcs).toEqual([["comentar_tarea", { p_tarea: "t1", p_texto: "Revisá el punto 2", p_estudiante: "u1" }]]);
    expect(el.textContent).toContain("Revisá el punto 2");
  });
  it("borra un comentario solo si confirma", async () => {
    const el = await montarProfe();
    vi.stubGlobal("confirm", () => false);
    await clic(boton(el, "Borrar")); expect(rpcs).toEqual([]);
    vi.stubGlobal("confirm", () => true);
    await clic(boton(el, "Borrar"));
    expect(rpcs).toEqual([["borrar_comentario", { p_comentario: "a" }]]);
    expect(el.textContent).toContain("Comentario borrado"); expect(el.querySelectorAll(".coment")).toHaveLength(1);
  });
  it("si falla el borrado lo avisa y el comentario sigue", async () => {
    vi.stubGlobal("confirm", () => true);
    const el = await montarProfe();
    errorRpc = "boom";
    await clic(boton(el, "Borrar"));
    expect(el.textContent).toContain("No se pudo borrar el comentario"); expect(el.querySelectorAll(".coment")).toHaveLength(2);
  });
});

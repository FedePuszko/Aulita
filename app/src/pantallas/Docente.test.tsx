import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const llamadas: { rpc: [string, unknown][]; insert: [string, unknown][]; update: [unknown, string][]; delete: string[] } = { rpc: [], insert: [], update: [], delete: [] };
let errorMod: { code: string } | null = null;
let filasMod: object[] = [{ id: "m1" }];
let errorInsert: { code: string } | null = null;
let errorRpc: object | null = null;

vi.mock("../lib/supabase", () => {
  const datos: Record<string, unknown[]> = {
    estudiantes: [],
    cursos: [{ id: "c1", nombre: "4.º A" }],
    materias: [{ id: "m1", curso_id: "c1", nombre: "Programación", color: "lila" }],
  };
  const lector = (t: string) => ({ select: () => ({ order: async () => ({ data: datos[t], error: null }) }) });
  return {
    URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
    supabase: {
      from: (t: string) => ({ ...lector(t),
        update: (v: unknown) => ({ eq: (_c: string, id: string) => ({ select: async () => { llamadas.update.push([v, id]); return { data: errorMod ? null : filasMod, error: errorMod }; } }) }),
        delete: () => ({ eq: (_c: string, id: string) => ({ select: async () => { llamadas.delete.push(id); return { data: errorMod ? null : filasMod, error: errorMod }; } }) }),
        insert: async (v: unknown) => { llamadas.insert.push([t, v]); return { error: errorInsert }; } }),
      rpc: async (n: string, a: unknown) => { llamadas.rpc.push([n, a]); return { data: "id", error: errorRpc }; },
      auth: { getSession: async () => ({ data: { session: null } }) },
    },
  };
});
vi.mock("../sesion", () => ({ useSesion: () => ({ salir: vi.fn() }) }));

import { Docente } from "./Docente";

async function montar() {
  const el = document.createElement("div"); document.body.appendChild(el);
  await act(async () => { createRoot(el).render(<Docente />); });
  return el;
}
function escribir(input: HTMLInputElement, valor: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(input, valor); input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("panel docente: cursos y materias", () => {
  beforeEach(() => { llamadas.rpc = []; llamadas.insert = []; llamadas.update = []; llamadas.delete = []; errorMod = null; filasMod = [{ id: "m1" }]; vi.restoreAllMocks(); errorInsert = null; errorRpc = null; document.body.innerHTML = ""; });

  it("muestra los cursos con sus materias", async () => {
    const el = await montar();
    expect(el.textContent).toContain("4.º A");
    expect(el.querySelector(".mat.lila")?.textContent).toContain("Programación");
  });
  it("crear curso llama a crear_curso con el nombre recortado y no con vacío", async () => {
    const el = await montar();
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Nombre del curso nuevo"]')!;
    const form = input.closest("form")!;
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(llamadas.rpc).toEqual([]);
    await act(async () => { escribir(input, "  5.º B  "); });
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(llamadas.rpc).toEqual([["crear_curso", { p_nombre: "5.º B" }]]);
    expect(el.textContent).toContain("Curso creado: 5.º B");
  });
  it("crear materia inserta curso, nombre y color; avisa si ya existe", async () => {
    const el = await montar();
    const input = el.querySelector<HTMLInputElement>('input[aria-label^="Nombre de la materia nueva"]')!;
    const form = input.closest("form")!;
    await act(async () => { escribir(input, " Redes "); });
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(llamadas.insert).toEqual([["materias", { curso_id: "c1", nombre: "Redes", color: "lila" }]]);
    expect(el.textContent).toContain("Materia creada: Redes");
    errorInsert = { code: "23505" };
    await act(async () => { escribir(input, "Redes"); });
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(el.textContent).toContain("Ya hay una materia con ese nombre");
  });
  it("corregir una materia: carga sus datos, guarda nombre y color con update y avisa", async () => {
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Nombre de la materia"]')!;
    expect(input.value).toBe("Programación");
    await act(async () => { escribir(input, "  Programación II "); });
    const sel = el.querySelector<HTMLSelectElement>('select[aria-label="Color de la materia a editar"]')!;
    await act(async () => { sel.value = "menta"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { input.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(llamadas.update).toEqual([[{ nombre: "Programación II", color: "menta" }, "m1"]]);
    expect(el.textContent).toContain("Materia actualizada: Programación II");
    expect(el.querySelector('input[aria-label="Nombre de la materia"]')).toBeNull();
  });
  it("corregir materia: nombre repetido, nombre vacío y fila sin permiso dan error claro", async () => {
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Nombre de la materia"]')!;
    const form = input.closest("form")!;
    await act(async () => { escribir(input, "   "); });
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(llamadas.update).toEqual([]);
    expect(el.textContent).toContain("Escribí el nombre de la materia");
    await act(async () => { escribir(input, "Redes"); });
    errorMod = { code: "23505" };
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(el.textContent).toContain("Ya hay una materia con ese nombre");
    errorMod = null; filasMod = [];
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(el.textContent).toContain("No se pudo guardar la materia");
    expect(el.textContent).not.toContain("Materia actualizada");
  });
  it("cancelar cierra el formulario de edición sin guardar", async () => {
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    const cancelar = [...el.querySelectorAll("button")].find((b) => b.textContent === "Cancelar")!;
    await act(async () => { cancelar.click(); });
    expect(el.querySelector('input[aria-label="Nombre de la materia"]')).toBeNull();
    expect(llamadas.update).toEqual([]);
  });
  it("borrar materia: pide confirmación; si se cancela no borra; si se acepta borra", async () => {
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    const borrar = () => [...el.querySelectorAll("button")].find((b) => b.textContent === "Borrar materia")!;
    vi.stubGlobal("confirm", () => false);
    await act(async () => { borrar().click(); });
    expect(llamadas.delete).toEqual([]);
    vi.stubGlobal("confirm", () => true);
    await act(async () => { borrar().click(); });
    expect(llamadas.delete).toEqual(["m1"]);
    expect(el.textContent).toContain("Materia borrada: Programación");
  });
  it("borrar una materia con tareas o notas (23503) explica por qué no se puede", async () => {
    vi.stubGlobal("confirm", () => true);
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    errorMod = { code: "23503" };
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Borrar materia")!.click(); });
    expect(el.textContent).toContain("tiene tareas o notas");
    expect(el.textContent).not.toContain("Materia borrada");
  });
  it("borrar sin permiso (ninguna fila afectada) no dice que se borró", async () => {
    vi.stubGlobal("confirm", () => true);
    const el = await montar();
    await act(async () => { el.querySelector<HTMLButtonElement>('button[aria-label="Editar la materia Programación"]')!.click(); });
    filasMod = [];
    await act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === "Borrar materia")!.click(); });
    expect(el.textContent).toContain("No se pudo borrar la materia");
  });
  it("si falla crear el curso muestra un error y no dice que se creó", async () => {
    errorRpc = { message: "x" };
    const el = await montar();
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Nombre del curso nuevo"]')!;
    await act(async () => { escribir(input, "5.º B"); });
    await act(async () => { input.closest("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(el.textContent).toContain("No se pudo crear el curso");
    expect(el.textContent).not.toContain("Curso creado");
  });
});

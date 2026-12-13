import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const llamadas: { rpc: [string, unknown][]; insert: [string, unknown][] } = { rpc: [], insert: [] };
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
      from: (t: string) => ({ ...lector(t), insert: async (v: unknown) => { llamadas.insert.push([t, v]); return { error: errorInsert }; } }),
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
  beforeEach(() => { llamadas.rpc = []; llamadas.insert = []; errorInsert = null; errorRpc = null; document.body.innerHTML = ""; });

  it("muestra los cursos con sus materias", async () => {
    const el = await montar();
    expect(el.textContent).toContain("4.º A");
    expect(el.querySelector(".mat.lila")?.textContent).toBe("Programación");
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

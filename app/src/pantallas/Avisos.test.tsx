import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorLectura: string | null = null;
let errorRpc: { message: string } | null = null;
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
      rpc: async (n: string, a: Record<string, unknown>) => { rpcs.push([n, a]); return { data: null, error: errorRpc }; },
    },
  };
});
vi.mock("../sesion", () => ({ useSesion: () => ({ estado: { tipo: "estudiante", apodo: "luna", aprobado: true, baja: false, debePin: false }, salir: vi.fn() }) }));

import { Anuncios } from "./Anuncios";
import { Avisos } from "./Avisos";
import { DocenteAnuncios } from "./DocenteAnuncios";
import { Inicio } from "./Inicio";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, texto: string | RegExp) =>
  [...el.querySelectorAll("button")].find((b) => (typeof texto === "string" ? b.textContent?.trim() === texto : texto.test(b.textContent ?? "")))!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${label}"]`)!;
  const proto = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true }));
});
const iso = (d: number) => new Date(2026, 11, d, 10, 0).toISOString();

beforeEach(() => {
  rpcs.length = 0; errorLectura = null; errorRpc = null; document.body.innerHTML = "";
  datos = {
    anuncios: [
      { id: "a1", curso_id: "c1", materia_id: null, titulo: "Reunión de padres", texto: "<b>Jueves</b> a las 18", fijado: false, creado_en: iso(10) },
      { id: "a2", curso_id: "c1", materia_id: "m1", titulo: "Traer placa", texto: "Para el lunes", fijado: true, creado_en: iso(5) },
      { id: "a3", curso_id: "c1", materia_id: null, titulo: "Feriado", texto: "No hay clases", fijado: false, creado_en: iso(12) },
    ],
    notificaciones: [
      { id: "n1", estudiante_id: "u1", tipo: "nota", titulo: "Nueva nota", detalle: "Programación: 9", creada_en: iso(12), leida: false },
      { id: "n2", estudiante_id: "u1", tipo: "tarea_modificada", titulo: "Cambió una tarea", detalle: "", creada_en: iso(11), leida: false },
      { id: "n3", estudiante_id: "u1", tipo: "anuncio", titulo: "Anuncio de tu curso", detalle: "Feriado", creada_en: iso(9), leida: true },
    ],
    estudiantes: [{ id: "u1", avisos_silenciados: false }],
  };
});

describe("anuncios del estudiante", () => {
  it("fijados primero, texto como texto y los marca como leídos", async () => {
    const el = await montar(<Anuncios onVolver={() => {}} />);
    const titulos = [...el.querySelectorAll("article b")].map((b) => b.textContent);
    expect(titulos).toEqual(["📌 Traer placa", "Feriado", "Reunión de padres"]);
    expect(el.textContent).toContain("<b>Jueves</b> a las 18"); expect(el.querySelector("article b b")).toBeNull();
    expect(rpcs).toEqual([["marcar_anuncios_leidos", undefined]]);
  });
  it("sin anuncios lo dice; si falla la carga avisa y no marca nada", async () => {
    datos.anuncios = [];
    expect((await montar(<Anuncios onVolver={() => {}} />)).textContent).toContain("Todavía no hay anuncios");
    document.body.innerHTML = ""; rpcs.length = 0; errorLectura = "anuncios";
    const el = await montar(<Anuncios onVolver={() => {}} />);
    expect(el.textContent).toContain("No se pudieron cargar los anuncios"); expect(rpcs).toEqual([]);
  });
});

describe("campanita de avisos", () => {
  it("lista los avisos con su tipo, resalta los nuevos y los marca leídos", async () => {
    const el = await montar(<Avisos silenciado={false} onCambio={() => {}} onVolver={() => {}} />);
    expect(el.querySelectorAll(".curso")).toHaveLength(3); expect(el.querySelectorAll(".curso.nuevo")).toHaveLength(2);
    expect(el.textContent).toContain("Nueva nota"); expect(el.textContent).toContain("Programación: 9"); expect(el.textContent).toContain("Tarea modificada");
    expect(rpcs).toEqual([["marcar_notificaciones_leidas", undefined]]);
  });
  it("silenciar llama a la base y avisa al padre; si falla no cambia", async () => {
    const cambio = vi.fn();
    const el = await montar(<Avisos silenciado={false} onCambio={cambio} onVolver={() => {}} />);
    rpcs.length = 0;
    await clic(el.querySelector('input[aria-label="Silenciar el contador de avisos"]')!);
    expect(rpcs).toEqual([["silenciar_avisos", { p_silenciar: true }]]); expect(cambio).toHaveBeenCalledWith(true);
    cambio.mockClear(); errorRpc = { message: "x" };
    await clic(el.querySelector('input[aria-label="Silenciar el contador de avisos"]')!);
    expect(cambio).not.toHaveBeenCalled(); expect(el.textContent).toContain("No se pudo cambiar la opción");
  });
  it("sin avisos y con error de carga", async () => {
    datos.notificaciones = [];
    expect((await montar(<Avisos silenciado={false} onCambio={() => {}} onVolver={() => {}} />)).textContent).toContain("No tenés avisos");
    document.body.innerHTML = ""; errorLectura = "notificaciones";
    expect((await montar(<Avisos silenciado={false} onCambio={() => {}} onVolver={() => {}} />)).textContent).toContain("No se pudieron cargar los avisos");
  });
});

describe("inicio: contador de la campanita", () => {
  it("muestra cuántos avisos sin leer hay", async () => {
    const el = await montar(<Inicio />);
    expect(boton(el, /Avisos/).textContent).toContain("(2)");
  });
  it("sin avisos sin leer no muestra número", async () => {
    datos.notificaciones = datos.notificaciones.filter((n) => n.leida);
    const el = await montar(<Inicio />);
    expect(boton(el, /Avisos/).textContent).not.toMatch(/\d/);
  });
  it("silenciada no muestra el número, pero los avisos siguen en la lista", async () => {
    datos.estudiantes = [{ id: "u1", avisos_silenciados: true }];
    const el = await montar(<Inicio />);
    expect(boton(el, /Avisos/).textContent).not.toMatch(/\d/);
    await clic(boton(el, /Avisos/));
    expect(el.querySelectorAll(".curso")).toHaveLength(3);
  });
  it("desde el inicio se llega a notas y anuncios y se vuelve", async () => {
    const el = await montar(<Inicio />);
    await clic(boton(el, "Anuncios")); expect(el.textContent).toContain("Traer placa");
    await clic(boton(el, /Volver al inicio/)); expect(el.textContent).toContain("¡Hola, luna!");
    await clic(boton(el, "Mis notas")); expect(el.textContent).toContain("Mis notas");
  });
});

describe("anuncios del docente", () => {
  const curso = { id: "c1", nombre: "4.º A", materias: [{ id: "m1", nombre: "Programación" }] };
  it("lista los del curso con su destino", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    expect(el.textContent).toContain("Programación"); expect(el.textContent).toContain("Todo el curso");
  });
  it("publica a todo el curso con el texto recortado y vacía el formulario", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    await escribir(el, "Título del anuncio", "  Examen  "); await escribir(el, "Texto del anuncio", " Es el viernes ");
    await clic(el.querySelector('input[aria-label="Fijar arriba"]')!);
    await clic(boton(el, "Publicar anuncio"));
    expect(rpcs).toEqual([["publicar_anuncio", { p_curso: "c1", p_materia: null, p_titulo: "Examen", p_texto: "Es el viernes", p_fijar: true }]]);
    expect(el.textContent).toContain("Anuncio publicado");
    expect((el.querySelector('[aria-label="Título del anuncio"]') as HTMLInputElement).value).toBe("");
  });
  it("puede publicar para una materia", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    await act(async () => { const s = el.querySelector("select")!; s.value = "m1"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await escribir(el, "Título del anuncio", "Hola"); await escribir(el, "Texto del anuncio", "Chau");
    await clic(boton(el, "Publicar anuncio"));
    expect(rpcs[0][1]).toMatchObject({ p_materia: "m1", p_fijar: false });
  });
  it("no publica vacío ni demasiado largo", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    await clic(boton(el, "Publicar anuncio")); expect(el.textContent).toContain("Escribí un título");
    await escribir(el, "Título del anuncio", "t"); await escribir(el, "Texto del anuncio", "x".repeat(301)); await clic(boton(el, "Publicar anuncio"));
    expect(el.textContent).toContain("muy largo"); expect(rpcs).toEqual([]);
  });
  it("si no tiene permiso lo explica; otros errores, sin detalles técnicos", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    await escribir(el, "Título del anuncio", "t"); await escribir(el, "Texto del anuncio", "x");
    errorRpc = { message: "Sin permiso" }; await clic(boton(el, "Publicar anuncio")); expect(el.textContent).toContain("No tenés permiso");
    errorRpc = { message: "duplicate key SQLSTATE" }; await clic(boton(el, "Publicar anuncio"));
    expect(el.textContent).toContain("No se pudo publicar"); expect(el.textContent).not.toContain("SQLSTATE");
  });
  it("borra solo si confirma", async () => {
    const el = await montar(<DocenteAnuncios curso={curso} onVolver={() => {}} />);
    vi.stubGlobal("confirm", () => false); await clic(boton(el, /Borrar/)); expect(rpcs).toEqual([]);
    vi.stubGlobal("confirm", () => true); await clic(el.querySelector('button[aria-label="Borrar el anuncio Traer placa"]')!);
    expect(rpcs).toEqual([["borrar_anuncio", { p_anuncio: "a2" }]]);
  });
});

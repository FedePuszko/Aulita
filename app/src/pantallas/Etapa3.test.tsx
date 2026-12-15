import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setSystemTime(new Date(2026, 11, 14, 10, 0)); // lunes 14/12/2026

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorEn: string | null = null; // "tabla:op"
const rpcs: [string, Record<string, unknown>][] = [];
const inserts: [string, Fila][] = [];
const borrados: [string, string][] = [];
const subidas: string[] = [];
const abiertas: string[] = [];

vi.mock("../lib/supabase", () => {
  function consulta(tabla: string) {
    const filtros: [string, unknown][] = [];
    const filas = () => (datos[tabla] ?? []).filter((r) => filtros.every(([c, v]) => !(c in r) || r[c] === v));
    const error = () => (errorEn === `${tabla}:select` ? { message: "x" } : null);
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
      from: (t: string) => ({
        select: () => consulta(t),
        insert: async (f: Fila) => {
          if (errorEn === `${t}:insert`) return { error: { message: "100 recursos" } };
          inserts.push([t, f]); datos[t] = [...(datos[t] ?? []), { id: `n${inserts.length}`, ...f }]; return { error: null };
        },
        update: () => ({ eq: () => ({ select: async () => ({ data: [], error: null }) }) }),
        delete: () => ({ eq: (_c: string, v: string) => ({ select: async () => {
          if (errorEn === `${t}:delete`) return { data: null, error: { message: "tiene autoevaluaciones" } };
          borrados.push([t, v]); datos[t] = (datos[t] ?? []).filter((r) => r.id !== v); return { data: [{}], error: null };
        } }) }),
      }),
      rpc: async (n: string, a: Record<string, unknown>) => { rpcs.push([n, a]); return errorEn === `rpc:${n}` ? { data: null, error: { message: "mal" } } : { data: null, error: null }; },
      storage: { from: () => ({
        upload: async (r: string) => { subidas.push(r); return { error: null }; },
        createSignedUrl: async (r: string) => { abiertas.push(r); return { data: { signedUrl: "https://x.supabase.co/firmada" }, error: null }; },
      }) },
    },
  };
});

import { DocenteMaterial } from "./DocenteMaterial";
import { DocenteProgreso } from "./DocenteProgreso";
import { DocenteRecorrido } from "./DocenteRecorrido";
import { DocenteRecursos } from "./DocenteRecursos";
import { Recorrido } from "./Recorrido";
import { Recursos } from "./Recursos";

const mat = { id: "m1", nombre: "Programación", color: "lila", curso: "5° A" };
async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, t: string | RegExp) => [...el.querySelectorAll("button")].find((b) => (typeof t === "string" ? b.textContent?.trim() === t : t.test(b.textContent ?? "")))!;
const porLabel = <T extends Element>(el: HTMLElement, l: string) => el.querySelector<T>(`[aria-label="${l}"]`)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = porLabel<HTMLInputElement | HTMLTextAreaElement>(el, label);
  const proto = i instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true }));
});

beforeEach(() => {
  rpcs.length = 0; inserts.length = 0; borrados.length = 0; subidas.length = 0; abiertas.length = 0; errorEn = null; document.body.innerHTML = "";
  vi.stubGlobal("confirm", () => true); vi.stubGlobal("open", vi.fn());
  datos = {
    materias: [{ id: "m1", curso_id: "c1", nombre: "Programación", color: "lila" }],
    unidades: [
      { id: "u1", materia_id: "m1", orden: 1, nombre: "Variables", fecha_inicio: "2026-10-01", fecha_fin: "2026-11-01" },
      { id: "u2", materia_id: "m1", orden: 2, nombre: "Funciones", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-30" },
      { id: "u3", materia_id: "m1", orden: 3, nombre: "Clases", fecha_inicio: "2027-02-01", fecha_fin: "2027-03-01" },
    ],
    subtemas: [{ id: "s1", unidad_id: "u1", orden: 1, nombre: "Tipos" }, { id: "s2", unidad_id: "u1", orden: 2, nombre: "Ámbito" }],
    autoevaluaciones: [{ unidad_id: "u1", estudiante_id: "e1", nivel: 4 }, { unidad_id: "u1", estudiante_id: "e2", nivel: 2 }],
    repasos: [{ subtema_id: "s2", estudiante_id: "e2" }],
    estudiantes: [{ id: "e1", curso_id: "c1", apodo: "luna", estado: "aprobado" }, { id: "e2", curso_id: "c1", apodo: "sol", estado: "aprobado" }, { id: "e3", curso_id: "c1", apodo: "nuevo", estado: "pendiente" }],
    tareas: [{ id: "t1", materia_id: "m1", estado: "publicada", archivada: false }, { id: "t2", materia_id: "m1", estado: "publicada", archivada: false }],
    tarea_entregas: [{ tarea_id: "t1", estudiante_id: "e1", estado: "completa" }],
    notas_bimestre: [],
    recursos: [
      { id: "r1", materia_id: "m1", categoria: "sitio", titulo: "MDN", descripcion: "Docs", url: "https://developer.mozilla.org" },
      { id: "r2", materia_id: "m1", categoria: "otro", titulo: "Peligro", descripcion: "", url: "javascript:alert(1)" },
    ],
    tarea_archivos: [{ id: "a1", tarea_id: "t1", archivo: "m1/t1/x.pdf", nombre: "guia.pdf" }],
  };
});

describe("recorrido del estudiante", () => {
  it("muestra el avance y bloquea las unidades que no empezaron", async () => {
    const el = await montar(<Recorrido onVolver={() => {}} />);
    expect(porLabel(el, "Avance del recorrido").textContent).toContain("1 de 3");
    expect(porLabel(el, "Unidad Clases").className).toContain("bloqueada");
    expect(porLabel(el, "Unidad Clases").textContent).toContain("🔒");
    expect(porLabel(el, "Autoevaluación de Clases")).toBeNull();
    expect(porLabel(el, "Autoevaluación de Funciones")).toBeNull(); // en curso, todavía no terminó
    expect(porLabel(el, "Autoevaluación de Variables")).toBeTruthy();
  });
  it("exige elegir un nivel y guarda con rpc autoevaluar", async () => {
    datos.autoevaluaciones = []; datos.repasos = [];
    const el = await montar(<Recorrido onVolver={() => {}} />);
    await clic(porLabel(el, "Guardar autoevaluación de Variables"));
    expect(rpcs).toHaveLength(0); expect(el.textContent).toContain("Elegí cuánto lo entendiste");
    await clic(porLabel(el, "3 - Entendí lo básico")); await clic(porLabel(el, "Guardar autoevaluación de Variables"));
    expect(rpcs[0][0]).toBe("autoevaluar");
  });
  it("si falla el guardado avisa sin exponer detalles", async () => {
    datos.autoevaluaciones = []; datos.repasos = []; errorEn = "rpc:autoevaluar";
    const el = await montar(<Recorrido onVolver={() => {}} />);
    await clic(porLabel(el, "5 - Lo domino")); await clic(porLabel(el, "Repasar Tipos"));
    await clic(porLabel(el, "Guardar autoevaluación de Variables"));
    expect(rpcs[0]).toEqual(["autoevaluar", { p_unidad: "u1", p_nivel: 5, p_repasar: ["s1"] }]);
    expect(el.textContent).toContain("No se pudo guardar tu autoevaluación");
    expect(el.textContent).not.toContain("mal");
  });
  it("error de lectura se avisa", async () => {
    errorEn = "unidades:select";
    expect((await montar(<Recorrido onVolver={() => {}} />)).textContent).toContain("No se pudo cargar el recorrido");
  });
});

describe("recursos del estudiante", () => {
  it("agrupa por categoría y solo linkea https; javascript: queda como texto", async () => {
    const el = await montar(<Recursos onVolver={() => {}} />);
    const links = [...el.querySelectorAll("a")];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://developer.mozilla.org");
    expect(links[0].getAttribute("rel")).toContain("noopener");
    expect(el.textContent).toContain("Peligro");
  });
});

describe("recorrido del docente", () => {
  it("lista unidades y resume autoevaluaciones con apodos", async () => {
    const el = await montar(<DocenteRecorrido materia={mat} onVolver={() => {}} />);
    expect(porLabel(el, "Autoevaluaciones de Variables").textContent).toContain("2 de 2 respondieron");
    expect(porLabel(el, "Autoevaluaciones de Variables").textContent).toContain("promedio 3");
    expect(el.textContent).toContain("sol");
    expect(el.textContent).toContain("repasar: Ámbito");
  });
  it("valida la unidad (fin antes del inicio) y no inserta", async () => {
    const el = await montar(<DocenteRecorrido materia={mat} onVolver={() => {}} />);
    await clic(boton(el, "Nueva unidad"));
    await escribir(el, "Nombre de la unidad", "Arreglos"); await escribir(el, "Inicio de la unidad", "2026-12-10"); await escribir(el, "Fin de la unidad", "2026-12-01");
    await clic(boton(el, "Guardar unidad"));
    expect(inserts).toHaveLength(0); expect(el.querySelector('[role="alert"], .aviso')).toBeTruthy();
  });
  it("crea una unidad con orden siguiente", async () => {
    const el = await montar(<DocenteRecorrido materia={mat} onVolver={() => {}} />);
    await clic(boton(el, "Nueva unidad"));
    await escribir(el, "Nombre de la unidad", "Arreglos"); await escribir(el, "Inicio de la unidad", "2026-12-01"); await escribir(el, "Fin de la unidad", "2026-12-10");
    await clic(boton(el, "Guardar unidad"));
    expect(inserts[0]).toEqual(["unidades", { materia_id: "m1", orden: 4, nombre: "Arreglos", fecha_inicio: "2026-12-01", fecha_fin: "2026-12-10" }]);
  });
  it("agrega un subtema y explica por qué no se borra una unidad con autoevaluaciones", async () => {
    const el = await montar(<DocenteRecorrido materia={mat} onVolver={() => {}} />);
    await escribir(el, "Nuevo subtema de Funciones", "Parámetros");
    await clic(porLabel(el, "Agregar subtema a Funciones"));
    expect(inserts[0][0]).toBe("subtemas"); expect(inserts[0][1].nombre).toBe("Parámetros");
    errorEn = "unidades:delete";
    await clic(porLabel(el, "Borrar la unidad Variables"));
    expect(el.textContent).toContain("ya tiene autoevaluaciones");
  });
});

describe("recursos del docente", () => {
  it("rechaza enlaces que no son https y guarda los válidos", async () => {
    const el = await montar(<DocenteRecursos materia={mat} onVolver={() => {}} />);
    await escribir(el, "Título del recurso", "Guía"); await escribir(el, "Enlace del recurso", "http://inseguro.com");
    await clic(boton(el, "Agregar recurso"));
    expect(inserts).toHaveLength(0);
    await escribir(el, "Enlace del recurso", "https://ok.com/guia");
    await clic(boton(el, "Agregar recurso"));
    expect(inserts[0][1]).toMatchObject({ materia_id: "m1", titulo: "Guía", url: "https://ok.com/guia", categoria: "material_docente" });
  });
  it("borra con confirmación", async () => {
    const el = await montar(<DocenteRecursos materia={mat} onVolver={() => {}} />);
    await clic(porLabel(el, "Borrar el recurso MDN"));
    expect(borrados).toContainEqual(["recursos", "r1"]);
  });
});

describe("progreso del docente", () => {
  it("calcula tareas y autoevaluaciones por estudiante aprobado", async () => {
    const el = await montar(<DocenteProgreso materia={mat} onVolver={() => {}} />);
    expect(porLabel(el, "Progreso de luna").textContent).toContain("1 de 2");
    expect(porLabel(el, "Progreso de sol").textContent).toContain("0 de 2");
    expect(porLabel(el, "Progreso de nuevo")).toBeNull();
    expect(porLabel(el, "Progreso de luna").textContent).toContain("1 de 3 unidades");
  });
});

describe("material de tareas", () => {
  it("lista, abre con URL firmada y quita archivos", async () => {
    const el = await montar(<DocenteMaterial tarea={{ id: "t1", titulo: "TP 1" }} materia={mat} onVolver={() => {}} />);
    expect(el.textContent).toContain("guia.pdf");
    await clic(porLabel(el, "Descargar guia.pdf"));
    expect(abiertas).toEqual(["m1/t1/x.pdf"]);
    await clic(porLabel(el, "Quitar guia.pdf"));
    expect(borrados).toContainEqual(["tarea_archivos", "a1"]);
  });
  it("no deja pasar de 3 archivos entre los que ya hay y los nuevos", async () => {
    datos.tarea_archivos = [1, 2, 3].map((i) => ({ id: `a${i}`, tarea_id: "t1", archivo: `m1/t1/${i}.pdf`, nombre: `${i}.pdf` }));
    const el = await montar(<DocenteMaterial tarea={{ id: "t1", titulo: "TP 1" }} materia={mat} onVolver={() => {}} />);
    const input = porLabel<HTMLInputElement>(el, "Elegir archivos de material");
    const f = new File(["x"], "nuevo.pdf", { type: "application/pdf" });
    Object.defineProperty(input, "files", { value: [f], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await clic(boton(el, "Subir material"));
    expect(subidas).toHaveLength(0); expect(el.textContent).toContain("hasta 3 archivos");
  });
  it("sube un archivo y lo registra en la tarea", async () => {
    datos.tarea_archivos = [];
    const el = await montar(<DocenteMaterial tarea={{ id: "t1", titulo: "TP 1" }} materia={mat} onVolver={() => {}} />);
    const input = porLabel<HTMLInputElement>(el, "Elegir archivos de material");
    Object.defineProperty(input, "files", { value: [new File(["x"], "Mi guía.pdf", { type: "application/pdf" })], configurable: true });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await clic(boton(el, "Subir material"));
    expect(subidas[0]).toMatch(/^m1\/t1\/\d+-0-/);
    expect(inserts[0]).toMatchObject(["tarea_archivos", { tarea_id: "t1", nombre: "Mi guía.pdf" }]);
  });
});

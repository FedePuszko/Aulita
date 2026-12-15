import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorLectura: string | null = null;
let errorRpc: { message: string } | null = null;
let errorUrl = false;
const rpcs: [string, Record<string, unknown>][] = [];
const urls: [string, unknown][] = [];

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
      storage: { from: () => ({ createSignedUrl: async (ruta: string, seg: number, op: unknown) => { urls.push([ruta, op]); return errorUrl ? { data: null, error: { message: "x" } } : { data: { signedUrl: `https://firmada/${seg}/${ruta}` }, error: null }; } }) },
    },
  };
});

import { CorregirEntrega } from "./CorregirEntrega";
import { DocenteEntregas } from "./DocenteEntregas";

const tarea = { id: "t1", titulo: "TP Herencia", con_nota: true, xp: 100 };
const materia = { id: "m1", nombre: "Programación", color: "lila", curso: "4.º A" };
const volver = vi.fn();
const abrirVentana = vi.fn();

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, texto: string | RegExp) =>
  [...el.querySelectorAll("button")].find((b) => (typeof texto === "string" ? b.textContent?.trim() === texto : texto.test(b.textContent ?? "")))!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const elegir = (el: HTMLElement, etiqueta: string, valor: string) => act(async () => {
  const s = el.querySelector<HTMLSelectElement>(`select[aria-label="${etiqueta}"]`)!;
  s.value = valor; s.dispatchEvent(new Event("change", { bubbles: true }));
});
const escribir = (el: HTMLElement, etiqueta: string, valor: string) => act(async () => {
  const c = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[aria-label="${etiqueta}"]`)!;
  const proto = c instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(c, valor); c.dispatchEvent(new Event("input", { bubbles: true }));
});

beforeEach(() => {
  rpcs.length = 0; urls.length = 0; errorLectura = null; errorRpc = null; errorUrl = false; volver.mockReset(); abrirVentana.mockReset();
  vi.stubGlobal("open", abrirVentana); document.body.innerHTML = "";
});

describe("docente: entregas de una tarea", () => {
  beforeEach(() => {
    datos = {
      materias: [{ id: "m1", curso_id: "c1" }],
      estudiantes: [
        { id: "u1", apodo: "luna", estado: "aprobado" }, { id: "u2", apodo: "sol", estado: "aprobado" }, { id: "u3", apodo: "rio", estado: "aprobado" },
        { id: "u4", apodo: "mar", estado: "pendiente" }, { id: "u5", apodo: "ola", estado: "baja" },
      ],
      tarea_entregas: [
        { id: "e1", tarea_id: "t1", estudiante_id: "u1", estado: "entregada", envio: 2, nota: null },
        { id: "e2", tarea_id: "t1", estudiante_id: "u2", estado: "completa", envio: 1, nota: 9 },
        { id: "e9", tarea_id: "otra", estudiante_id: "u3", estado: "completa", envio: 1, nota: 5 },
      ],
      tarea_criterios: [], tarea_items: [], tarea_entrega_archivos: [], entrega_puntajes: [],
    };
  });

  it("lista solo a los estudiantes aprobados, con su estado, ordenados por lo que falta corregir", async () => {
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    const filas = [...el.querySelectorAll(".fila")].map((f) => f.textContent ?? "");
    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatch(/luna.*entregada.*envío 2/);
    expect(filas[1]).toMatch(/rio.*pendiente/);
    expect(filas[2]).toMatch(/sol.*completa.*nota 9/);
    expect(el.textContent).not.toContain("mar"); expect(el.textContent).not.toContain("ola");
    expect(el.textContent).toContain("1 por corregir · 0 con correcciones pedidas · 1 sin entregar · 1 completas");
  });
  it("Corregir solo en las entregadas, Ver en las demás y nada en las que no entregaron", async () => {
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    expect(boton(el, "Corregir")).toBeTruthy(); expect(boton(el, "Ver")).toBeTruthy();
    expect(el.querySelectorAll(".fila button")).toHaveLength(2);
  });
  it("una entrega de otra tarea no se mezcla", async () => {
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    expect([...el.querySelectorAll(".fila")].find((f) => f.textContent?.includes("rio"))?.textContent).not.toContain("nota 5");
  });
  it("sin estudiantes aprobados lo dice", async () => {
    datos.estudiantes = [{ id: "u4", apodo: "mar", estado: "pendiente" }];
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    expect(el.textContent).toContain("Todavía no hay estudiantes aprobados");
  });
  it("si no se pueden leer las entregas muestra un error", async () => {
    errorLectura = "tarea_entregas";
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    expect(el.textContent).toContain("No se pudieron cargar las entregas");
  });
  it("Corregir abre la corrección de esa entrega y se puede volver a la lista", async () => {
    datos.tarea_entregas = [{ id: "e1", tarea_id: "t1", estudiante_id: "u1", estado: "entregada", envio: 1, checks: [], nota: null, devolucion: null, xp_otorgado: 0 }];
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    await clic(boton(el, "Corregir"));
    expect(el.querySelector("h1")?.textContent).toBe("luna · TP Herencia");
    await clic(boton(el, "← Volver a las entregas"));
    expect(el.querySelector("h1")?.textContent).toBe("TP Herencia");
  });
  it("al corregir vuelve a la lista con el aviso y la lista se recarga", async () => {
    datos.tarea_entregas = [{ id: "e1", tarea_id: "t1", estudiante_id: "u1", estado: "entregada", envio: 1, checks: [], nota: null, devolucion: null, xp_otorgado: 0 }];
    const el = await montar(<DocenteEntregas tarea={tarea} materia={materia} onVolver={volver} />);
    await clic(boton(el, "Corregir"));
    await escribir(el, "Nota final", "8");
    await clic(boton(el, /Marcar completa/));
    expect(el.querySelector("h1")?.textContent).toBe("TP Herencia");
    expect(el.textContent).toContain("Entrega de luna completa.");
  });
});

describe("docente: corregir una entrega", () => {
  const entrega = { id: "e1", estado: "entregada", envio: 2, checks: ["i1"], nota: null, devolucion: null, xp_otorgado: 0 };
  beforeEach(() => {
    datos = {
      tarea_entregas: [entrega],
      tarea_criterios: [{ id: "c1", tarea_id: "t1", nombre: "Funciona", peso: 60, descripcion: "Corre" }, { id: "c2", tarea_id: "t1", nombre: "Claridad", peso: 40, descripcion: "" }],
      tarea_items: [{ id: "i1", tarea_id: "t1", texto: "Compila" }, { id: "i2", tarea_id: "t1", texto: "Tiene comentarios" }],
      tarea_entrega_archivos: [
        { entrega_id: "e1", envio: 1, archivo: "u1/t1/1-1-viejo.zip", nombre: "viejo.zip" },
        { entrega_id: "e1", envio: 2, archivo: "u1/t1/2-1-informe.pdf", nombre: "Informe.pdf" },
      ],
      entrega_puntajes: [],
    };
  });
  const montarCorreccion = (t = tarea) => montar(<CorregirEntrega tarea={t} entregaId="e1" apodo="luna" onVolver={volver} />);

  it("muestra solo los archivos del envío actual, el checklist tildado y la rúbrica", async () => {
    const el = await montarCorreccion();
    expect(el.textContent).toContain("Informe.pdf"); expect(el.textContent).not.toContain("viejo.zip");
    expect(el.textContent).toContain("envío 2");
    expect(el.textContent).toContain("✅ Compila"); expect(el.textContent).toContain("⬜ Tiene comentarios");
    expect(el.textContent).toContain("Funciona"); expect(el.textContent).toContain("(60%)"); expect(el.textContent).toContain("Corre");
    expect(el.querySelectorAll("select")).toHaveLength(2);
  });
  it("descargar pide un enlace temporal de un minuto y lo abre sin ejecutar nada", async () => {
    const el = await montarCorreccion();
    await clic(boton(el, "Descargar"));
    expect(urls).toEqual([["u1/t1/2-1-informe.pdf", { download: "Informe.pdf" }]]);
    expect(abrirVentana).toHaveBeenCalledWith("https://firmada/60/u1/t1/2-1-informe.pdf", "_blank", "noopener,noreferrer");
  });
  it("si no se puede generar el enlace muestra un error y no abre nada", async () => {
    errorUrl = true;
    const el = await montarCorreccion();
    await clic(boton(el, "Descargar"));
    expect(el.textContent).toContain("No se pudo abrir el archivo"); expect(abrirVentana).not.toHaveBeenCalled();
  });
  it("propone la nota según la rúbrica, se puede cambiar a mano y se envía lo que quedó", async () => {
    const el = await montarCorreccion();
    expect(el.textContent).not.toContain("Nota sugerida");
    await elegir(el, "Nivel de Funciona", "4"); await elegir(el, "Nivel de Claridad", "2");
    expect(el.textContent).toContain("Nota sugerida por la rúbrica: 8.");
    expect((el.querySelector('[aria-label="Nota final"]') as HTMLInputElement).value).toBe("8");
    await escribir(el, "Nota final", "7,5");
    await elegir(el, "Nivel de Claridad", "4");
    expect((el.querySelector('[aria-label="Nota final"]') as HTMLInputElement).value).toBe("7,5"); // no se pisa lo escrito
    await escribir(el, "Devolución", "  Buen trabajo  ");
    await clic(boton(el, "Marcar completa (+100 XP)"));
    expect(rpcs).toEqual([["corregir_tarea", { p_entrega: "e1", p_resultado: "completa", p_nota: 7.5, p_devolucion: "Buen trabajo", p_niveles: [{ criterio: "c1", nivel: 4 }, { criterio: "c2", nivel: 4 }] }]]);
    expect(volver).toHaveBeenCalledWith("Entrega de luna completa.");
  });
  it("no completa con la rúbrica sin puntuar ni con una nota inválida", async () => {
    const el = await montarCorreccion();
    await clic(boton(el, /Marcar completa/));
    expect(el.textContent).toContain("Puntuá todos los criterios");
    await elegir(el, "Nivel de Funciona", "3"); await elegir(el, "Nivel de Claridad", "3");
    await escribir(el, "Nota final", "11");
    await clic(boton(el, /Marcar completa/));
    expect(el.textContent).toContain("La nota va de 1 a 10");
    expect(rpcs).toEqual([]); expect(volver).not.toHaveBeenCalled();
  });
  it("pedir correcciones exige devolución y no manda nota", async () => {
    const el = await montarCorreccion();
    await clic(boton(el, "Pedir correcciones"));
    expect(el.textContent).toContain("escribí una devolución"); expect(rpcs).toEqual([]);
    await elegir(el, "Nivel de Funciona", "1");
    await escribir(el, "Devolución", "Falta el punto 3");
    await clic(boton(el, "Pedir correcciones"));
    expect(rpcs).toEqual([["corregir_tarea", { p_entrega: "e1", p_resultado: "a_corregir", p_nota: null, p_devolucion: "Falta el punto 3", p_niveles: [{ criterio: "c1", nivel: 1 }] }]]);
    expect(volver).toHaveBeenCalledWith("Le pediste correcciones a luna.");
  });
  it("una tarea sin nota no pide nota y completa con nota nula", async () => {
    datos.tarea_criterios = [];
    const el = await montarCorreccion({ ...tarea, con_nota: false, xp: 0 });
    expect(el.textContent).toContain("no lleva nota"); expect(el.querySelector('[aria-label="Nota final"]')).toBeNull();
    await clic(boton(el, "Marcar completa"));
    expect(rpcs[0][1]).toMatchObject({ p_resultado: "completa", p_nota: null, p_niveles: [] });
  });
  it("si la base rechaza la corrección muestra el motivo o uno genérico, sin detalles técnicos", async () => {
    const el = await montarCorreccion();
    await elegir(el, "Nivel de Funciona", "3"); await elegir(el, "Nivel de Claridad", "3");
    errorRpc = { message: "Esa entrega ya no está para corregir" };
    await clic(boton(el, /Marcar completa/));
    expect(el.textContent).toContain("Esa entrega ya no está para corregir");
    errorRpc = { message: 'insert or update on table "entrega_puntajes" violates foreign key constraint' };
    await clic(boton(el, /Marcar completa/));
    expect(el.textContent).toContain("No se pudo guardar la corrección"); expect(el.textContent).not.toContain("foreign key");
    expect(volver).not.toHaveBeenCalled();
    expect((boton(el, /Marcar completa/) as HTMLButtonElement).disabled).toBe(false);
  });
  it("una entrega reenviada trae los niveles de la corrección anterior", async () => {
    datos.entrega_puntajes = [{ entrega_id: "e1", criterio_id: "c1", nivel: 2 }, { entrega_id: "e1", criterio_id: "c2", nivel: 3 }];
    const el = await montarCorreccion();
    expect(el.querySelector<HTMLSelectElement>('select[aria-label="Nivel de Funciona"]')!.value).toBe("2");
    expect(el.querySelector<HTMLSelectElement>('select[aria-label="Nivel de Claridad"]')!.value).toBe("3");
  });
  it("una entrega ya corregida se ve sin poder cambiarla", async () => {
    datos.tarea_entregas = [{ ...entrega, estado: "completa", nota: 9, devolucion: "Muy bien", xp_otorgado: 100 }];
    datos.entrega_puntajes = [{ entrega_id: "e1", criterio_id: "c1", nivel: 4 }, { entrega_id: "e1", criterio_id: "c2", nivel: 3 }];
    const el = await montarCorreccion();
    expect(el.textContent).toContain("ya fue corregida"); expect(el.textContent).toContain("Muy bien"); expect(el.textContent).toContain("XP otorgado: 100");
    expect((el.querySelector('[aria-label="Nota final"]') as HTMLInputElement).value).toBe("9");
    expect([...el.querySelectorAll("select")].every((s) => s.disabled)).toBe(true);
    expect([...el.querySelectorAll("button")].some((b) => /Marcar completa|Pedir correcciones/.test(b.textContent ?? ""))).toBe(false);
  });
  it("una entrega que espera la corrección del estudiante lo aclara", async () => {
    datos.tarea_entregas = [{ ...entrega, estado: "a_corregir", devolucion: "Falta algo" }];
    const el = await montarCorreccion();
    expect(el.textContent).toContain("esperando que el estudiante la vuelva a entregar");
  });
  it("la devolución del estudiante se muestra como texto, no como HTML", async () => {
    datos.tarea_entregas = [{ ...entrega, estado: "completa", nota: 8, devolucion: "<img src=x onerror=alert(1)>" }];
    const el = await montarCorreccion();
    expect(el.querySelector(".consigna img")).toBeNull();
  });
  it("muestra el hilo privado de ese estudiante en esa tarea", async () => {
    datos.tarea_entregas = [{ ...entrega, estudiante_id: "u1" }];
    datos.tarea_comentarios = [
      { id: "k1", tarea_id: "t1", estudiante_id: "u1", de: "estudiante", texto: "Una duda", creado_en: new Date().toISOString() },
      { id: "k2", tarea_id: "t1", estudiante_id: "u2", de: "estudiante", texto: "De otro estudiante", creado_en: new Date().toISOString() },
    ];
    const el = await montarCorreccion();
    expect(el.textContent).toContain("Comentarios privados"); expect(el.textContent).toContain("Una duda");
    expect(el.textContent).not.toContain("De otro estudiante"); expect(el.textContent).toContain("luna");
  });
  it("si la entrega no se puede abrir muestra un error y deja volver", async () => {
    datos.tarea_entregas = [];
    const el = await montarCorreccion();
    expect(el.textContent).toContain("No se pudo abrir la entrega");
    await clic(boton(el, "← Volver a las entregas")); expect(volver).toHaveBeenCalled();
  });
});

import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let errorRpc: { message: string } | null = null;
let errorSubida: { message: string } | null = null;
const rpcs: [string, Record<string, unknown>][] = [];
const subidas: string[] = [];

vi.mock("../lib/supabase", () => {
  function consulta(tabla: string) {
    const filtros: [string, unknown][] = [];
    const filas = () => (datos[tabla] ?? []).filter((r) => filtros.every(([c, v]) => !(c in r) || r[c] === v));
    const q = {
      then: (ok: (x: unknown) => unknown, ko: (x: unknown) => unknown) => Promise.resolve({ data: filas(), error: null }).then(ok, ko),
      eq: (c: string, v: unknown) => { filtros.push([c, v]); return q; },
      order: () => q, limit: () => q,
      maybeSingle: async () => ({ data: filas()[0] ?? null, error: null }),
    };
    return q;
  }
  return {
    URL_SUPABASE: "https://x.supabase.co", CLAVE_ANON: "k", configurado: true,
    supabase: {
      from: (t: string) => ({ select: () => consulta(t) }),
      rpc: async (n: string, a: Record<string, unknown>) => {
        if (["revisar_logros", "mi_progreso", "mis_logros", "foro_listar", "cuestionario_ver"].includes(n)) return { data: null, error: null }; // llamadas de ambiente del inicio
        rpcs.push([n, a]); return { data: "e1", error: errorRpc };
      },
      storage: { from: () => ({ upload: async (ruta: string) => { if (!errorSubida) subidas.push(ruta); return { error: errorSubida }; } }) },
      auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) },
    },
  };
});
vi.mock("../sesion", () => ({ useSesion: () => ({ estado: { tipo: "estudiante", apodo: "luna", aprobado: true, baja: false, debePin: false }, salir: vi.fn() }) }));

import { Inicio } from "./Inicio";

const montar = async () => {
  const el = document.createElement("div"); document.body.appendChild(el);
  await act(async () => { createRoot(el).render(<Inicio />); });
  return el;
};
const boton = (el: HTMLElement, texto: string | RegExp) =>
  [...el.querySelectorAll("button")].find((b) => (typeof texto === "string" ? b.textContent?.trim() === texto : texto.test(b.textContent ?? "")))!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const elegir = (el: HTMLElement, archivos: { name: string; size: number }[]) => act(async () => {
  const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: archivos.map((a) => new File([new Uint8Array(Math.min(a.size, 8))], a.name)), configurable: true });
  // el tamaño real se simula: File no deja fijar size, así que se redefine
  const lista = Array.from(input.files as unknown as File[]);
  lista.forEach((f, i) => Object.defineProperty(f, "size", { value: archivos[i].size }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
const marcarConfirmo = (el: HTMLElement) => clic([...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((c) => c.parentElement?.textContent?.includes("Confirmo que mis archivos"))!);

const tareaBase = { id: "t1", materia_id: "m1", titulo: "TP Herencia", consigna: "Armá las clases.", fecha_limite: "2099-12-18", duracion: "semanal", bimestre: 4, xp: 100, con_nota: true, obligatoria: true };

describe("estudiante: inicio y lista de tareas", () => {
  beforeEach(() => {
    rpcs.length = 0; subidas.length = 0; errorRpc = null; errorSubida = null; document.body.innerHTML = "";
    datos = {
      materias: [{ id: "m1", nombre: "Programación", color: "lila" }],
      tareas: [
        tareaBase,
        { ...tareaBase, id: "t2", titulo: "TP Redes", fecha_limite: "2020-01-01" },
        { ...tareaBase, id: "t3", titulo: "TP Listo", obligatoria: false },
        { ...tareaBase, id: "t4", titulo: "TP Corregir" },
      ],
      tarea_entregas: [
        { id: "e3", tarea_id: "t3", estado: "completa", nota: 9, xp_otorgado: 100 },
        { id: "e4", tarea_id: "t4", estado: "a_corregir", nota: null, xp_otorgado: 0 },
      ],
    };
  });

  it("el inicio calcula nivel y XP con lo ganado", async () => {
    datos.tarea_entregas = [{ id: "a", tarea_id: "t3", estado: "completa", xp_otorgado: 700 }, { id: "b", tarea_id: "t4", estado: "completa", xp_otorgado: 500 }];
    const el = await montar();
    expect(el.textContent).toContain("¡Hola, luna!");
    expect(el.textContent).toContain("Nivel 3");
    expect(el.textContent).toContain("200 / 500 XP");
    expect((el.querySelector(".barra i") as HTMLElement).style.width).toBe("40%");
  });
  it("sin entregas empieza en el nivel 1", async () => {
    datos.tarea_entregas = [];
    const el = await montar();
    expect(el.textContent).toContain("Nivel 1"); expect(el.textContent).toContain("0 / 500 XP");
  });
  it("lista las tareas con materia, estado, fecha, XP, opcional, nota y vencimiento", async () => {
    const el = await montar();
    await clic(boton(el, "Mis tareas"));
    expect(el.textContent).toContain("Mis tareas");
    const filas = [...el.querySelectorAll(".tarea")].map((f) => f.textContent ?? "");
    expect(filas).toHaveLength(4);
    expect(el.querySelector(".mat.lila")?.textContent).toBe("Programación");
    expect(filas.find((f) => f.includes("TP Herencia"))).toMatch(/pendiente.*4\.º bimestre · vence 18\/12 · 100 XP/);
    expect(filas.find((f) => f.includes("TP Redes"))).toContain("(vencida)");
    expect(filas.find((f) => f.includes("TP Listo"))).toMatch(/completa.*opcional.*nota 9/);
    expect(filas.find((f) => f.includes("TP Corregir"))).toContain("a corregir");
    expect(filas.find((f) => f.includes("TP Herencia"))).not.toContain("vencida");
  });
  it("los filtros cuentan y muestran solo el estado elegido", async () => {
    const el = await montar();
    await clic(boton(el, "Mis tareas"));
    expect(boton(el, /^Todas/).textContent).toBe("Todas (4)");
    expect(boton(el, /^Pendientes/).textContent).toBe("Pendientes (2)");
    expect(boton(el, /^Entregadas/).textContent).toBe("Entregadas (0)");
    await clic(boton(el, /^Pendientes/));
    expect([...el.querySelectorAll(".tarea")]).toHaveLength(2);
    await clic(boton(el, /^Entregadas/));
    expect(el.textContent).toContain("No hay tareas en este estado");
    await clic(boton(el, /^Todas/));
    expect([...el.querySelectorAll(".tarea")]).toHaveLength(4);
  });
  it("sin tareas publicadas lo dice", async () => {
    datos.tareas = [];
    const el = await montar();
    await clic(boton(el, "Mis tareas"));
    expect(el.textContent).toContain("Todavía no hay tareas publicadas");
  });
  it("se puede volver al inicio", async () => {
    const el = await montar();
    await clic(boton(el, "Mis tareas")); await clic(boton(el, "← Volver al inicio"));
    expect(el.textContent).toContain("¡Hola, luna!");
  });
});

describe("estudiante: detalle y entrega de una tarea", () => {
  const abrir = async (titulo: string) => {
    const el = await montar();
    await clic(boton(el, "Mis tareas"));
    await clic([...el.querySelectorAll(".tarea")].find((f) => f.textContent?.includes(titulo))!);
    return el;
  };
  beforeEach(() => {
    rpcs.length = 0; subidas.length = 0; errorRpc = null; errorSubida = null; document.body.innerHTML = "";
    datos = {
      materias: [{ id: "m1", nombre: "Programación", color: "lila" }],
      tareas: [tareaBase, { ...tareaBase, id: "t2", titulo: "TP Entregado" }, { ...tareaBase, id: "t3", titulo: "TP Completo" }, { ...tareaBase, id: "t4", titulo: "TP Corregir" }],
      tarea_items: [{ id: "i1", tarea_id: "t1", texto: "Compila" }, { id: "i2", tarea_id: "t1", texto: "Tiene comentarios" }],
      tarea_criterios: [
        { id: "c1", tarea_id: "t1", nombre: "Funciona", peso: 60, descripcion: "Corre sin errores" }, { id: "c2", tarea_id: "t1", nombre: "Claridad", peso: 40, descripcion: "" },
        { id: "c3", tarea_id: "t3", nombre: "Funciona", peso: 100, descripcion: "" },
      ],
      tarea_entregas: [
        { id: "e2", tarea_id: "t2", estado: "entregada", envio: 1, checks: [], nota: null, devolucion: null, xp_otorgado: 0 },
        { id: "e3", tarea_id: "t3", estado: "completa", envio: 1, checks: [], nota: 8.5, devolucion: "Muy bien", xp_otorgado: 100 },
        { id: "e4", tarea_id: "t4", estado: "a_corregir", envio: 1, checks: [], nota: null, devolucion: "Falta el punto 3", xp_otorgado: 0 },
      ],
      tarea_entrega_archivos: [
        { entrega_id: "e2", envio: 1, nombre: "tp.zip" },
        { entrega_id: "e4", envio: 1, nombre: "viejo.py" },
      ],
      entrega_puntajes: [{ entrega_id: "e3", criterio_id: "c3", nivel: 4 }],
    };
  });

  it("muestra la consigna, el checklist, la rúbrica y el formulario de entrega", async () => {
    const el = await abrir("TP Herencia");
    expect(el.querySelector("h1")?.textContent).toBe("TP Herencia");
    expect(el.textContent).toContain("Armá las clases.");
    expect(el.textContent).toContain("Compila"); expect(el.textContent).toContain("Tiene comentarios");
    expect(el.textContent).toContain("Funciona"); expect(el.textContent).toContain("(60%)"); expect(el.textContent).toContain("Corre sin errores");
    expect(el.querySelector('input[type="file"]')).toBeTruthy();
    expect(boton(el, "Entregar")).toBeTruthy();
  });
  it("al final de la tarea está el hilo privado con el profe", async () => {
    datos.tarea_comentarios = [{ id: "k1", tarea_id: "t1", estudiante_id: "u1", de: "profe", texto: "Cualquier duda, escribime", creado_en: new Date().toISOString() }];
    const el = await abrir("TP Herencia");
    expect(el.textContent).toContain("Comentarios privados"); expect(el.textContent).toContain("Cualquier duda, escribime"); expect(el.textContent).toContain("Tu profe");
    expect(el.querySelector('textarea[aria-label="Nuevo comentario"]')).toBeTruthy();
  });
  it("la consigna se muestra como texto, no como HTML", async () => {
    datos.tareas = [{ ...tareaBase, consigna: "<img src=x onerror=alert(1)><b>hola</b>" }];
    const el = await abrir("TP Herencia");
    expect(el.querySelector(".consigna img")).toBeNull();
    expect(el.querySelector(".consigna")?.textContent).toBe("<img src=x onerror=alert(1)><b>hola</b>");
  });
  it("no entrega sin archivos ni con un tipo no permitido, y no sube nada", async () => {
    const el = await abrir("TP Herencia");
    await marcarConfirmo(el);
    await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain("Elegí al menos un archivo");
    await elegir(el, [{ name: "virus.exe", size: 100 }]); await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain("no se acepta");
    expect(subidas).toEqual([]); expect(rpcs).toEqual([]);
  });
  it("sin la confirmación de datos personales no se sube nada", async () => {
    const el = await abrir("TP Herencia");
    await elegir(el, [{ name: "tp.pdf", size: 100 }]);
    await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain("Confirmá que tus archivos no tienen datos personales");
    expect(subidas).toEqual([]); expect(rpcs).toEqual([]);
  });
  it("rechaza más de 3 archivos y archivos de más de 10 MB sin subir nada", async () => {
    const el = await abrir("TP Herencia");
    await marcarConfirmo(el);
    await elegir(el, [1, 2, 3, 4].map((n) => ({ name: `a${n}.py`, size: 10 })));
    await clic(boton(el, "Entregar")); expect(el.textContent).toContain("hasta 3 archivos");
    await elegir(el, [{ name: "grande.zip", size: 11 * 1024 * 1024 }]);
    await clic(boton(el, "Entregar")); expect(el.textContent).toContain("más de 10 MB");
    expect(subidas).toEqual([]); expect(rpcs).toEqual([]);
  });
  it("entrega: sube cada archivo a su carpeta con nombre seguro y llama a enviar_tarea con los tildes", async () => {
    const el = await abrir("TP Herencia");
    await clic([...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((c) => c.parentElement?.textContent?.includes("Compila"))!);
    await elegir(el, [{ name: "Trabajo Práctico final.pdf", size: 2000 }, { name: "codigo.py", size: 500 }]);
    expect(el.textContent).toContain("Trabajo Práctico final.pdf");
    await marcarConfirmo(el);
    await clic(boton(el, "Entregar"));
    expect(subidas).toHaveLength(2);
    expect(subidas[0]).toMatch(/^u1\/t1\/\d+-1-Trabajo_Practico_final\.pdf$/);
    expect(subidas[1]).toMatch(/^u1\/t1\/\d+-2-codigo\.py$/);
    expect(rpcs).toHaveLength(1);
    expect(rpcs[0][0]).toBe("enviar_tarea");
    expect(rpcs[0][1]).toEqual({ p_tarea: "t1", p_archivos: subidas, p_nombres: ["Trabajo Práctico final.pdf", "codigo.py"], p_checks: ["i1"] });
    expect(el.textContent).toContain("¡Entregado!");
  });
  it("si falla la subida de un archivo no se envía la entrega", async () => {
    errorSubida = { message: "boom" };
    const el = await abrir("TP Herencia");
    await elegir(el, [{ name: "tp.pdf", size: 100 }]); await marcarConfirmo(el);
    await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain('No se pudo subir "tp.pdf"');
    expect(rpcs).toEqual([]); expect(el.textContent).not.toContain("¡Entregado!");
    expect((boton(el, "Entregar") as HTMLButtonElement).disabled).toBe(false);
  });
  it("si la base rechaza la entrega muestra su motivo o uno genérico, sin filtrar detalles técnicos", async () => {
    errorRpc = { message: "Ya está entregada o completa" };
    const el = await abrir("TP Herencia");
    await elegir(el, [{ name: "tp.pdf", size: 100 }]); await marcarConfirmo(el);
    await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain("Ya está entregada o completa");
    errorRpc = { message: 'duplicate key value violates unique constraint "tarea_entregas_pkey"' };
    await clic(boton(el, "Entregar"));
    expect(el.textContent).toContain("No se pudo enviar la entrega");
    expect(el.textContent).not.toContain("duplicate key");
  });
  it("una tarea entregada no se puede volver a entregar y lista lo enviado", async () => {
    const el = await abrir("TP Entregado");
    expect(el.textContent).toContain("Entregaste esta tarea");
    expect(el.textContent).toContain("tp.zip");
    expect(el.querySelector('input[type="file"]')).toBeNull();
    expect([...el.querySelectorAll("button")].some((b) => /Entregar/.test(b.textContent ?? ""))).toBe(false);
  });
  it("una tarea a corregir muestra la devolución y permite entregar de nuevo", async () => {
    const el = await abrir("TP Corregir");
    expect(el.textContent).toContain("Falta el punto 3");
    expect(el.textContent).toContain("viejo.py");
    expect(boton(el, "Entregar de nuevo")).toBeTruthy();
    expect(el.querySelector('input[type="file"]')).toBeTruthy();
  });
  it("una tarea completa muestra nota, XP, devolución y nivel por criterio, sin formulario", async () => {
    const el = await abrir("TP Completo");
    expect(el.textContent).toContain("Tu nota: 8.5"); expect(el.textContent).toContain("Ganaste 100 XP"); expect(el.textContent).toContain("Muy bien");
    expect(el.textContent).toContain("nivel 4 de 4");
    expect(el.querySelector('input[type="file"]')).toBeNull();
  });
  it("si la tarea ya no se puede abrir muestra un error y deja volver a la lista", async () => {
    const el = await montar();
    await clic(boton(el, "Mis tareas"));
    datos.tareas = [];
    await clic([...el.querySelectorAll(".tarea")][0]);
    expect(el.textContent).toContain("No se pudo abrir la tarea");
    datos.tareas = [tareaBase];
    await clic(boton(el, "← Volver a mis tareas"));
    expect(el.querySelectorAll(".tarea").length).toBe(1);
  });
});

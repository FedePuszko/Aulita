import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Fila = Record<string, unknown>;
let datos: Record<string, Fila[]> = {};
let respuestas: Record<string, unknown> = {};
let fallan: string[] = [];
const rpcs: [string, Record<string, unknown>][] = [];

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
        rpcs.push([n, a]);
        if (fallan.includes(n)) return { data: null, error: { message: "mal" } };
        return { data: Object.hasOwn(respuestas, n) ? respuestas[n] : null, error: null };
      },
    },
  };
});

import { Cuestionario } from "./Cuestionario";
import { DocenteCuestionario } from "./DocenteCuestionario";
import { Foro } from "./Foro";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, t: string | RegExp) => [...el.querySelectorAll("button")].find((b) => (typeof t === "string" ? b.textContent?.trim() === t : t.test(b.textContent ?? "")))!;
const porLabel = <T extends Element>(el: HTMLElement, l: string) => el.querySelector<T>(`[aria-label="${l}"]`)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribirTA = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = porLabel<HTMLTextAreaElement>(el, label);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true }));
});
const enviarForm = (el: HTMLElement) => act(async () => { el.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const msgs = [
  { id: "m1", autor: "luna", avatar: "a2", es_profe: false, texto: "¿Para cuándo es?", creado_en: "2026-12-14T10:00:00Z", mio: true, avisos: 0 },
  { id: "m2", autor: "sol", avatar: "a3", es_profe: false, texto: "Mensaje raro", creado_en: "2026-12-14T11:00:00Z", mio: false, avisos: 2 },
  { id: "m3", autor: "Profe Ana", avatar: "d1", es_profe: true, texto: "Para el viernes", creado_en: "2026-12-14T12:00:00Z", mio: false, avisos: 0 },
];

beforeEach(() => { rpcs.length = 0; fallan = []; respuestas = {}; datos = {}; document.body.innerHTML = ""; vi.stubGlobal("confirm", () => true); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("foro", () => {
  it("el estudiante puede borrar lo suyo y avisar de lo ajeno, no del profe", async () => {
    respuestas.foro_listar = msgs;
    const el = await montar(<Foro tareaId="t1" esProfe={false} />);
    expect(el.textContent).toContain("Para el viernes");
    expect(porLabel(el, "Borrar el mensaje de luna")).toBeTruthy();
    expect(porLabel(el, "Borrar el mensaje de sol")).toBeNull();
    expect(porLabel(el, "Avisar al profe del mensaje de sol")).toBeTruthy();
    expect(porLabel(el, "Avisar al profe del mensaje de Profe Ana")).toBeNull();
    expect(el.textContent).not.toContain("aviso");
    await clic(porLabel(el, "Avisar al profe del mensaje de sol"));
    expect(rpcs.some(([n, a]) => n === "foro_avisar" && a.p_mensaje === "m2")).toBe(true);
  });
  it("el docente ve los avisos, puede borrar cualquiera y marcar revisado", async () => {
    respuestas.foro_listar = msgs;
    const el = await montar(<Foro tareaId="t1" esProfe />);
    expect(el.textContent).toContain("2 avisos");
    expect(porLabel(el, "Borrar el mensaje de sol")).toBeTruthy();
    expect(porLabel(el, "Avisar al profe del mensaje de sol")).toBeNull();
    await clic(porLabel(el, "Marcar como revisado el mensaje de sol"));
    expect(rpcs.some(([n]) => n === "foro_resolver")).toBe(true);
    await clic(porLabel(el, "Borrar el mensaje de sol"));
    expect(rpcs.some(([n, a]) => n === "foro_borrar" && a.p_mensaje === "m2")).toBe(true);
  });
  it("no envía mensajes con enlaces: ni llama a la base", async () => {
    respuestas.foro_listar = [];
    const el = await montar(<Foro tareaId="t1" esProfe={false} />);
    await escribirTA(el, "Mensaje del foro", "entrá a https://malo.com");
    await enviarForm(el);
    expect(el.textContent).toContain("No se pueden compartir enlaces");
    expect(rpcs.some(([n]) => n === "foro_publicar")).toBe(false);
  });
  it("publica un mensaje válido y recarga", async () => {
    respuestas.foro_listar = [];
    const el = await montar(<Foro tareaId="t1" esProfe={false} />);
    await escribirTA(el, "Mensaje del foro", "  ¿Se puede en parejas?  ");
    await enviarForm(el);
    expect(rpcs.find(([n]) => n === "foro_publicar")![1]).toEqual({ p_tarea: "t1", p_texto: "¿Se puede en parejas?" });
    expect(rpcs.filter(([n]) => n === "foro_listar").length).toBe(2);
  });
  it("si falla la carga o el envío, muestra un error legible", async () => {
    fallan = ["foro_listar"];
    const el = await montar(<Foro tareaId="t1" esProfe={false} />);
    expect(el.textContent).toContain("No se pudo cargar el foro");
  });
  it("muestra el texto como texto, nunca como HTML", async () => {
    respuestas.foro_listar = [{ ...msgs[0], texto: "<img src=x onerror=alert(1)>" }];
    const el = await montar(<Foro tareaId="t1" esProfe={false} />);
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toContain("<img");
  });
});

const quiz = [
  { pregunta: "p1", orden: 1, tipo: "multiple", enunciado: "¿Cuánto es 2+2?", opciones: [{ id: "o1", texto: "4" }, { id: "o2", texto: "5" }] },
  { pregunta: "p2", orden: 2, tipo: "desarrollo", enunciado: "Explicá tu método", opciones: [] },
];
const elegir = (el: HTMLElement, l: string) => act(async () => { porLabel<HTMLInputElement>(el, l).click(); });

describe("cuestionario del estudiante", () => {
  it("no deja enviar incompleto y manda las respuestas armadas", async () => {
    respuestas.cuestionario_ver = quiz;
    respuestas.cuestionario_enviar = { estado: "entregada", aciertos: 1, total: 1, nota: null };
    let enviado = 0;
    const el = await montar(<Cuestionario tareaId="t1" puedeResponder onEnviado={() => { enviado++; }} />);
    await clic(boton(el, "Enviar respuestas"));
    expect(el.textContent).toContain("Elegí una opción en cada pregunta");
    expect(rpcs.some(([n]) => n === "cuestionario_enviar")).toBe(false);
    await elegir(el, "Pregunta 1: 4");
    await clic(boton(el, "Enviar respuestas"));
    expect(el.textContent).toContain("Escribí tu respuesta");
    await escribirTA(el, "Respuesta a la pregunta 2", " sumando ");
    await clic(boton(el, "Enviar respuestas"));
    expect(rpcs.find(([n]) => n === "cuestionario_enviar")![1]).toEqual({ p_tarea: "t1", p_respuestas: [{ pregunta: "p1", opcion: "o1" }, { pregunta: "p2", texto: "sumando" }] });
    expect(el.textContent).toContain("Tu profe corrige");
    expect(enviado).toBe(1);
  });
  it("con solo opción múltiple muestra aciertos y nota", async () => {
    respuestas.cuestionario_ver = [quiz[0]];
    respuestas.cuestionario_enviar = { estado: "completa", aciertos: 1, total: 1, nota: 10 };
    const el = await montar(<Cuestionario tareaId="t1" puedeResponder onEnviado={() => {}} />);
    await elegir(el, "Pregunta 1: 4");
    await clic(boton(el, "Enviar respuestas"));
    expect(el.textContent).toContain("Acertaste 1 de 1. Tu nota: 10.");
  });
  it("sin permiso para responder no hay botón de enviar", async () => {
    respuestas.cuestionario_ver = quiz;
    const el = await montar(<Cuestionario tareaId="t1" puedeResponder={false} onEnviado={() => {}} />);
    expect(boton(el, "Enviar respuestas")).toBeUndefined();
  });
  it("si falla el envío avisa sin romper", async () => {
    respuestas.cuestionario_ver = [quiz[0]]; fallan = ["cuestionario_enviar"];
    const el = await montar(<Cuestionario tareaId="t1" puedeResponder onEnviado={() => {}} />);
    await elegir(el, "Pregunta 1: 4");
    await clic(boton(el, "Enviar respuestas"));
    expect(el.textContent).toContain("No se pudo enviar");
  });
});

describe("armado del cuestionario (docente)", () => {
  const tarea = { id: "t1", titulo: "Tarea 1" };
  const materia = { id: "m1", nombre: "Robótica", color: "#fff", curso: "6.º G" };
  it("carga lo existente y guarda con las reglas de la base", async () => {
    respuestas.cuestionario_editar = [{ ...quiz[0], opciones: [{ id: "o1", texto: "4", correcta: true }, { id: "o2", texto: "5", correcta: false }] }];
    datos.tarea_entregas = [];
    const el = await montar(<DocenteCuestionario tarea={tarea} materia={materia} onVolver={() => {}} />);
    expect(porLabel<HTMLTextAreaElement>(el, "Enunciado de la pregunta 1").value).toBe("¿Cuánto es 2+2?");
    await clic(boton(el, "Agregar a desarrollar"));
    await clic(boton(el, "Guardar cuestionario"));
    expect(el.textContent).toContain("no tiene enunciado");
    await escribirTA(el, "Enunciado de la pregunta 2", "Justificá");
    await clic(boton(el, "Guardar cuestionario"));
    const g = rpcs.find(([n]) => n === "cuestionario_guardar")![1] as { p_preguntas: { tipo: string }[] };
    expect(g.p_preguntas.map((p) => p.tipo)).toEqual(["multiple", "desarrollo"]);
    expect(JSON.stringify(g.p_preguntas)).toContain('"correcta":true');
    expect(el.textContent).toContain("Cuestionario guardado");
  });
  it("con entregas hechas queda bloqueado", async () => {
    respuestas.cuestionario_editar = [];
    datos.tarea_entregas = [{ id: "x", tarea_id: "t1" }];
    const el = await montar(<DocenteCuestionario tarea={tarea} materia={materia} onVolver={() => {}} />);
    expect(el.textContent).toContain("ya tiene entregas");
    expect(boton(el, "Guardar cuestionario")).toBeUndefined();
    expect(boton(el, "Agregar opción múltiple")).toBeUndefined();
  });
});

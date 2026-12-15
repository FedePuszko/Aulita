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
      order: () => q,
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
vi.mock("../sesion", () => ({ useSesion: () => ({ estado: { tipo: "estudiante", apodo: "luna", aprobado: true }, salir: () => {} }) }));

import { Inicio } from "./Inicio";
import { DocenteLogros } from "./DocenteLogros";
import { Logros } from "./Logros";
import { Perfil } from "./Perfil";
import { Ranking } from "./Ranking";
import { Tutorial } from "./Tutorial";

async function montar(el: JSX.Element) {
  const cont = document.createElement("div"); document.body.appendChild(cont);
  await act(async () => { createRoot(cont).render(el); });
  return cont;
}
const boton = (el: HTMLElement, t: string | RegExp) => [...el.querySelectorAll("button")].find((b) => (typeof t === "string" ? b.textContent?.trim() === t : t.test(b.textContent ?? "")))!;
const porLabel = <T extends Element>(el: HTMLElement, l: string) => el.querySelector<T>(`[aria-label="${l}"]`)!;
const clic = (b: Element) => act(async () => { b.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escribir = (el: HTMLElement, label: string, v: string) => act(async () => {
  const i = porLabel<HTMLInputElement>(el, label);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true }));
});
const prog = (o: Record<string, unknown> = {}) => [{ xp_total: 1250, nivel: 3, racha_actual: 4, racha_maxima: 9, logros: 2, avatar: "a2", ranking_visible: true, tutorial_visto: true, ...o }];

beforeEach(() => {
  rpcs.length = 0; fallan = []; respuestas = {}; document.body.innerHTML = ""; vi.stubGlobal("confirm", () => true);
  datos = {
    tarea_entregas: [], notificaciones: [], estudiantes: [{ id: "e1", curso_id: "c1", apodo: "sol", estado: "aprobado" }, { id: "e2", curso_id: "c1", apodo: "mar", estado: "aprobado" }, { id: "e3", curso_id: "c1", apodo: "nuevo", estado: "pendiente" }],
    materias: [{ id: "m1", curso_id: "c1" }],
    logros_def: [{ id: "l1", curso_id: "c1", nombre: "Gran equipo", descripcion: "Buen trabajo", icono: "trofeo", xp: 100 }],
    logros_ganados: [{ logro_id: "l1", estudiante_id: "e1" }],
  };
});
afterEach(() => { vi.useRealTimers(); });

describe("logros del estudiante", () => {
  it("los bloqueados salen en gris con candado y sin título; marca los logros como vistos", async () => {
    respuestas.mis_logros = [
      { id: "g1", ganado: true, nombre: "Primer paso", descripcion: "Completaste tu primera tarea.", icono: "estrella", xp: 50, obtenido_en: "2026-12-14T10:00:00Z", visto: false },
      { id: "g2", ganado: false, nombre: null, descripcion: null, icono: null, xp: null, obtenido_en: null, visto: null },
    ];
    const el = await montar(<Logros onVolver={() => {}} />);
    expect(porLabel(el, "Logros ganados").textContent).toContain("1 de 2");
    expect(porLabel(el, "Logro Primer paso").textContent).toContain("+50 XP");
    const b = porLabel(el, "Logro bloqueado");
    expect(b.className).toContain("bloqueado"); expect(b.textContent).toContain("🔒"); expect(b.textContent).not.toContain("null");
    expect(rpcs.map((r) => r[0])).toEqual(["mis_logros", "marcar_logros_vistos"]);
  });
  it("si falla, avisa sin detalles técnicos", async () => {
    fallan = ["mis_logros"];
    const el = await montar(<Logros onVolver={() => {}} />);
    expect(el.textContent).toContain("No se pudieron cargar los logros"); expect(el.textContent).not.toContain("mal");
  });
  it("un texto con HTML se muestra como texto", async () => {
    respuestas.mis_logros = [{ id: "g1", ganado: true, nombre: "<img src=x onerror=alert(1)>", descripcion: "<b>x</b>", icono: "toString", xp: 0, obtenido_en: null, visto: true }];
    const el = await montar(<Logros onVolver={() => {}} />);
    expect(el.querySelector("img")).toBeNull(); expect(el.querySelector(".ico")!.textContent).toBe("⭐");
  });
});

describe("ranking", () => {
  it("muestra la categoría, marca la propia fila y avisa si está fuera del top 10", async () => {
    respuestas.ranking_curso = [
      { posicion: 1, apodo: "sol", avatar: "a1", valor: "100", soy_yo: false },
      { posicion: 12, apodo: "luna", avatar: "a2", valor: "60.5", soy_yo: true },
    ];
    const el = await montar(<Ranking onVolver={() => {}} />);
    expect(rpcs[0]).toEqual(["ranking_curso", { p_cat: "asistencia" }]);
    expect(porLabel(el, "Puesto 12: luna (vos)").className).toBe("yo");
    expect(el.textContent).toContain("60,5 %"); expect(el.textContent).toContain("todavía no entrás al top 10");
    await clic(boton(el, "Racha"));
    expect(rpcs[1]).toEqual(["ranking_curso", { p_cat: "racha" }]); expect(el.textContent).toContain("días");
  });
  it("sin datos lo dice", async () => {
    respuestas.ranking_curso = [];
    expect((await montar(<Ranking onVolver={() => {}} />)).textContent).toContain("Todavía nadie tiene puntaje");
  });
});

describe("perfil", () => {
  it("muestra nivel, título, racha; cambia el avatar y la visibilidad en el ranking", async () => {
    respuestas.mi_progreso = prog();
    const el = await montar(<Perfil apodo="luna" onVolver={() => {}} onTutorial={() => {}} />);
    expect(porLabel(el, "Nivel y título").textContent).toBe("Nivel 3 · Explorador");
    expect(el.textContent).toContain("250 / 500 XP"); expect(el.textContent).toContain("1250 XP en total");
    await clic(porLabel(el, "Avatar a5"));
    expect(rpcs).toContainEqual(["elegir_avatar", { p_avatar: "a5" }]);
    await clic(porLabel(el, "Aparecer en el ranking del curso"));
    expect(rpcs).toContainEqual(["ranking_visibilidad", { p_visible: false }]);
    expect(el.textContent).toContain("Ya no aparecés en el ranking");
  });
  it("si falla un cambio avisa", async () => {
    respuestas.mi_progreso = prog(); fallan = ["elegir_avatar"];
    const el = await montar(<Perfil apodo="luna" onVolver={() => {}} onTutorial={() => {}} />);
    await clic(porLabel(el, "Avatar a5")); expect(el.textContent).toContain("No se pudo cambiar el avatar");
  });
});

describe("tutorial", () => {
  it("recorre los pasos y termina", async () => {
    const fin = vi.fn();
    const el = await montar(<Tutorial onTerminar={fin} />);
    expect(el.textContent).toContain("Paso 1 de 6"); expect(boton(el, "Anterior")).toBeUndefined();
    for (let i = 0; i < 5; i++) await clic(boton(el, "Siguiente"));
    expect(el.textContent).toContain("Paso 6 de 6"); await clic(boton(el, "Listo")); expect(fin).toHaveBeenCalledTimes(1);
  });
  it("se puede saltar", async () => {
    const fin = vi.fn(); const el = await montar(<Tutorial onTerminar={fin} />); await clic(boton(el, "Saltar")); expect(fin).toHaveBeenCalled();
  });
});

describe("inicio gamificado", () => {
  it("muestra nivel, título y racha, y el logro nuevo aparece y se va a los 3 segundos", async () => {
    vi.useFakeTimers();
    respuestas.mi_progreso = prog(); respuestas.revisar_logros = [{ id: "g1", nombre: "Primer paso", descripcion: "x", icono: "estrella", xp: 50 }];
    respuestas.mis_logros = [{ id: "g1", ganado: true, nombre: "Primer paso", descripcion: "x", icono: "estrella", xp: 50, obtenido_en: null, visto: false }];
    const el = await montar(<Inicio />);
    expect(el.textContent).toContain("Nivel 3 · Explorador"); expect(el.textContent).toContain("Racha: 4 días");
    expect(el.querySelector(".popup-logro")!.textContent).toContain("Primer paso");
    expect(porLabel(el, "Logros, 1 nuevos")).toBeTruthy(); // la sección queda marcada hasta abrirla
    await act(async () => { vi.advanceTimersByTime(2900); }); expect(el.querySelector(".popup-logro")).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(200); }); expect(el.querySelector(".popup-logro")).toBeNull();
  });
  it("la primera vez muestra el tutorial y al terminar avisa a la base", async () => {
    respuestas.mi_progreso = prog({ tutorial_visto: false });
    const el = await montar(<Inicio />);
    expect(el.querySelector('[role="dialog"]')).toBeTruthy();
    await clic(boton(el, "Saltar"));
    expect(el.querySelector('[role="dialog"]')).toBeNull(); expect(rpcs.map((r) => r[0])).toContain("tutorial_terminado");
  });
  it("si la base falla, el inicio sigue funcionando", async () => {
    fallan = ["revisar_logros", "mi_progreso", "mis_logros"];
    const el = await montar(<Inicio />);
    expect(el.textContent).toContain("Nivel 1"); expect(el.querySelector(".popup-logro")).toBeNull(); expect(el.querySelector('[role="dialog"]')).toBeNull();
  });
  it("abre Logros, Ranking y Mi perfil desde el inicio", async () => {
    respuestas.mi_progreso = prog(); respuestas.mis_logros = []; respuestas.ranking_curso = [];
    const el = await montar(<Inicio />);
    await clic(boton(el, /Logros/)); expect(el.textContent).toContain("logros desbloqueados"); await clic(boton(el, "← Volver al inicio"));
    await clic(boton(el, "Ranking")); expect(el.textContent).toContain("Todavía nadie tiene puntaje"); await clic(boton(el, "← Volver al inicio"));
    await clic(boton(el, "Mi perfil")); expect(el.textContent).toContain("Elegí tu avatar");
  });
});

describe("logros del docente", () => {
  const mat = { id: "m1", nombre: "Robótica", color: "menta", curso: "6.º G" };
  it("crea un logro con XP fija y valida el texto antes de llamar a la base", async () => {
    const el = await montar(<DocenteLogros materia={mat} onVolver={() => {}} />);
    await clic(boton(el, "Crear logro")); expect(rpcs.filter((r) => r[0] === "crear_logro_docente")).toHaveLength(0); expect(el.textContent).toContain("1 a 40");
    await escribir(el, "Nombre del logro", "Gran equipo"); await clic(boton(el, "Crear logro")); expect(el.textContent).toContain("descripción va de 1 a 120");
    await escribir(el, "Descripción del logro", "Buen trabajo"); await clic(boton(el, "Crear logro"));
    expect(rpcs).toContainEqual(["crear_logro_docente", { p_curso: "c1", p_nombre: "Gran equipo", p_descripcion: "Buen trabajo", p_icono: "estrella", p_xp: 100 }]);
    const xps = [...porLabel<HTMLSelectElement>(el, "XP del logro").options].map((o) => o.value); expect(xps).toEqual(["0", "50", "100", "150", "200"]);
  });
  it("otorga a un estudiante que no lo tiene y no ofrece a pendientes", async () => {
    const el = await montar(<DocenteLogros materia={mat} onVolver={() => {}} />);
    const sel = porLabel<HTMLSelectElement>(el, "Estudiante para Gran equipo");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Elegí un estudiante", "mar"]); // sol ya lo tiene; nuevo está pendiente
    await clic(porLabel(el, "Otorgar Gran equipo")); expect(el.textContent).toContain("Elegí a quién");
    await act(async () => { sel.value = "e2"; sel.dispatchEvent(new Event("change", { bubbles: true })); });
    await clic(porLabel(el, "Otorgar Gran equipo")); expect(rpcs).toContainEqual(["otorgar_logro", { p_logro: "l1", p_estudiante: "e2" }]);
  });
  it("borrar avisa si falla y cambia el avatar del docente", async () => {
    const el = await montar(<DocenteLogros materia={mat} onVolver={() => {}} />);
    fallan = ["borrar_logro_docente"]; await clic(porLabel(el, "Borrar el logro Gran equipo")); expect(el.textContent).toContain("si alguien ya lo ganó, queda");
    await clic(porLabel(el, "Avatar de docente d3")); expect(rpcs).toContainEqual(["elegir_avatar_docente", { p_avatar: "d3" }]);
  });
});

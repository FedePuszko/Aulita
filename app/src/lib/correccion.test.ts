import { describe, expect, it } from "vitest";
import { argumentosCorreccion, errorCorreccion, leerNota, notaSugerida, type Correccion } from "./correccion";

const crit = [{ id: "c1", peso: 60 }, { id: "c2", peso: 40 }];

describe("nota sugerida", () => {
  it("todo destacado da 10 y todo inicial da 2,5", () => {
    expect(notaSugerida(crit, { c1: 4, c2: 4 })).toBe(10);
    expect(notaSugerida(crit, { c1: 1, c2: 1 })).toBe(2.5);
  });
  it("pondera por el peso de cada criterio", () => {
    expect(notaSugerida(crit, { c1: 4, c2: 2 })).toBe(8); // 0,6·1 + 0,4·0,5 = 0,8
    expect(notaSugerida(crit, { c1: 2, c2: 4 })).toBe(7); // 0,6·0,5 + 0,4·1 = 0,7
    expect(notaSugerida(crit, { c1: 3, c2: 3 })).toBe(7.5);
  });
  it("redondea a un decimal", () => {
    expect(notaSugerida([{ id: "a", peso: 1 }, { id: "b", peso: 1 }, { id: "c", peso: 1 }], { a: 4, b: 4, c: 3 })).toBe(9.2);
  });
  it("sin rúbrica o con criterios sin puntuar no sugiere nada", () => {
    expect(notaSugerida([], {})).toBeNull();
    expect(notaSugerida(crit, { c1: 4 })).toBeNull();
    expect(notaSugerida(crit, { c1: 4, c2: 0 })).toBeNull();
  });
  it("funciona aunque los pesos no sumen 100", () => {
    expect(notaSugerida([{ id: "a", peso: 50 }], { a: 4 })).toBe(10);
  });
});

describe("leer la nota escrita", () => {
  it("acepta enteros, con coma y con punto", () => {
    expect(leerNota("8")).toBe(8); expect(leerNota("8,5")).toBe(8.5); expect(leerNota(" 7.5 ")).toBe(7.5); expect(leerNota("10")).toBe(10); expect(leerNota("1")).toBe(1);
  });
  it("rechaza fuera de rango, con más de un decimal o con texto", () => {
    for (const x of ["", "0", "0,9", "10,5", "11", "7,55", "ocho", "-3", "8,", ",5", "1e1", "8 9"]) expect(leerNota(x), x).toBeNull();
  });
});

const base: Correccion = { resultado: "completa", conNota: true, criterios: crit, niveles: { c1: 4, c2: 3 }, notaTexto: "9", devolucion: "" };

describe("validar la corrección", () => {
  it("una corrección completa y válida no da error", () => { expect(errorCorreccion(base)).toBe(""); });
  it("completar exige puntuar toda la rúbrica y una nota válida", () => {
    expect(errorCorreccion({ ...base, niveles: { c1: 4 } })).toContain("Puntuá todos los criterios");
    expect(errorCorreccion({ ...base, notaTexto: "" })).toContain("La nota va de 1 a 10");
    expect(errorCorreccion({ ...base, notaTexto: "11" })).toContain("La nota va de 1 a 10");
  });
  it("sin nota o sin rúbrica no se pide lo que no corresponde", () => {
    expect(errorCorreccion({ ...base, conNota: false, notaTexto: "" })).toBe("");
    expect(errorCorreccion({ ...base, criterios: [], niveles: {} })).toBe("");
  });
  it("pedir correcciones exige devolución, pero no nota ni rúbrica completa", () => {
    const pedir = { ...base, resultado: "a_corregir" as const, niveles: {}, notaTexto: "" };
    expect(errorCorreccion({ ...pedir, devolucion: "   " })).toContain("escribí una devolución");
    expect(errorCorreccion({ ...pedir, devolucion: "Falta el punto 3" })).toBe("");
  });
  it("la devolución tiene tope", () => {
    expect(errorCorreccion({ ...base, devolucion: "x".repeat(2001) })).toContain("demasiado larga");
    expect(errorCorreccion({ ...base, devolucion: "x".repeat(2000) })).toBe("");
  });
});

describe("argumentos para corregir_tarea", () => {
  it("completa con nota: manda nota numérica, devolución recortada y niveles en orden", () => {
    expect(argumentosCorreccion("e1", { ...base, notaTexto: "8,5", devolucion: "  Muy bien  " })).toEqual({
      p_entrega: "e1", p_resultado: "completa", p_nota: 8.5, p_devolucion: "Muy bien",
      p_niveles: [{ criterio: "c1", nivel: 4 }, { criterio: "c2", nivel: 3 }],
    });
  });
  it("sin nota o al pedir correcciones no manda nota; sin devolución manda null", () => {
    expect(argumentosCorreccion("e1", { ...base, conNota: false })).toMatchObject({ p_nota: null, p_devolucion: null });
    expect(argumentosCorreccion("e1", { ...base, resultado: "a_corregir", devolucion: "Rehacer", notaTexto: "9" })).toMatchObject({ p_resultado: "a_corregir", p_nota: null, p_devolucion: "Rehacer" });
  });
  it("solo manda los criterios puntuados", () => {
    expect(argumentosCorreccion("e1", { ...base, resultado: "a_corregir", devolucion: "x", niveles: { c2: 2 } }).p_niveles).toEqual([{ criterio: "c2", nivel: 2 }]);
  });
});

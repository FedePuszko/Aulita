import { describe, expect, it } from "vitest";
import { estadoDe, fechaCorta, hoyLocal, nivelDeXp, nombreSeguro, tamano, validarArchivos, vencida } from "./entregas";

const a = (name: string, size = 1000) => ({ name, size });

describe("validar archivos de una entrega", () => {
  it("acepta de 1 a 3 archivos permitidos", () => {
    expect(validarArchivos([a("tp.pdf")])).toBe("");
    expect(validarArchivos([a("a.py"), a("b.JS"), a("c.zip")])).toBe("");
  });
  it("rechaza sin archivos y con más de 3", () => {
    expect(validarArchivos([])).toContain("al menos un archivo");
    expect(validarArchivos([a("1.py"), a("2.py"), a("3.py"), a("4.py")])).toContain("hasta 3");
  });
  it("rechaza ejecutables y otros tipos, aunque tengan doble extensión", () => {
    expect(validarArchivos([a("virus.exe")])).toContain("no se acepta");
    expect(validarArchivos([a("foto.png")])).toContain("no se acepta");
    expect(validarArchivos([a("tp.pdf.exe")])).toContain("no se acepta");
    expect(validarArchivos([a("sinextension")])).toContain("no se acepta");
    expect(validarArchivos([a("zip")])).toContain("no se acepta");
  });
  it("rechaza archivos vacíos y de más de 10 MB; acepta justo 10 MB", () => {
    expect(validarArchivos([a("tp.pdf", 0)])).toContain("vacío");
    expect(validarArchivos([a("tp.pdf", 10 * 1024 * 1024 + 1)])).toContain("más de 10 MB");
    expect(validarArchivos([a("tp.pdf", 10 * 1024 * 1024)])).toBe("");
  });
  it("rechaza nombres repetidos sin importar mayúsculas", () => {
    expect(validarArchivos([a("TP.pdf"), a("tp.PDF")])).toContain("mismo nombre");
  });
});

describe("nombre seguro para el bucket", () => {
  it("saca tildes, espacios y símbolos y conserva la extensión en minúscula", () => {
    expect(nombreSeguro("Trabajo Práctico N°1 (final).PDF")).toBe("Trabajo_Practico_N_1_final.pdf");
    expect(nombreSeguro("año ñandú.zip")).toBe("ano_nandu.zip");
  });
  it("no deja el nombre vacío ni cortado de la extensión", () => {
    expect(nombreSeguro("....pdf")).toBe("archivo.pdf");
    expect(nombreSeguro("%%%.py")).toBe("archivo.py");
    expect(nombreSeguro("a".repeat(200) + ".js")).toBe("a".repeat(50) + ".js");
  });
  it("no permite subir de carpeta con barras ni puntos", () => {
    const n = nombreSeguro("../../otro/tp.zip");
    expect(n).not.toContain("/"); expect(n).not.toContain(".."); expect(n.endsWith(".zip")).toBe(true);
  });
});

describe("nivel, estado y fechas", () => {
  it("500 XP por nivel", () => {
    expect(nivelDeXp(0)).toEqual({ nivel: 1, enNivel: 0 });
    expect(nivelDeXp(499)).toEqual({ nivel: 1, enNivel: 499 });
    expect(nivelDeXp(500)).toEqual({ nivel: 2, enNivel: 0 });
    expect(nivelDeXp(1200)).toEqual({ nivel: 3, enNivel: 200 });
    expect(nivelDeXp(-5)).toEqual({ nivel: 1, enNivel: 0 });
  });
  it("sin entrega la tarea está pendiente", () => {
    expect(estadoDe(null)).toBe("pendiente"); expect(estadoDe(undefined)).toBe("pendiente");
    expect(estadoDe({ estado: "completa" })).toBe("completa"); expect(estadoDe({ estado: "rara" })).toBe("pendiente");
  });
  it("fecha corta, tamaños y vencimiento", () => {
    expect(fechaCorta("2026-12-18")).toBe("18/12"); expect(fechaCorta(null)).toBe("sin fecha");
    expect(tamano(500)).toBe("1 KB"); expect(tamano(2048)).toBe("2 KB"); expect(tamano(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(hoyLocal(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(vencida("2026-12-10", "pendiente", "2026-12-12")).toBe(true);
    expect(vencida("2026-12-12", "pendiente", "2026-12-12")).toBe(false);
    expect(vencida("2026-12-10", "a_corregir", "2026-12-12")).toBe(true);
    expect(vencida("2026-12-10", "entregada", "2026-12-12")).toBe(false);
    expect(vencida("2026-12-10", "completa", "2026-12-12")).toBe(false);
    expect(vencida(null, "pendiente", "2026-12-12")).toBe(false);
  });
});

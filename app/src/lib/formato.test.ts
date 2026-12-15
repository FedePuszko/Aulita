import { describe, expect, it } from "vitest";
import { errorComentario, fechaHora, notaTexto } from "./formato";

describe("formatos", () => {
  it("fecha y hora del dispositivo con dos dígitos", () => {
    const d = new Date(2026, 0, 5, 9, 7);
    expect(fechaHora(d.toISOString())).toBe("05/01 09:07");
  });
  it("fechas vacías o inválidas no rompen", () => {
    expect(fechaHora(null)).toBe(""); expect(fechaHora(undefined)).toBe(""); expect(fechaHora("")).toBe(""); expect(fechaHora("no es fecha")).toBe("");
  });
  it("notas con coma, sin ceros de más y con guion si no hay", () => {
    expect(notaTexto(8)).toBe("8"); expect(notaTexto(8.5)).toBe("8,5"); expect(notaTexto(7.25)).toBe("7,3");
    expect(notaTexto(10)).toBe("10"); expect(notaTexto(null)).toBe("—"); expect(notaTexto(undefined)).toBe("—");
  });
  it("valida el comentario: no vacío y hasta 300", () => {
    expect(errorComentario("   ")).toContain("Escribí algo");
    expect(errorComentario("hola")).toBe("");
    expect(errorComentario("x".repeat(300))).toBe("");
    expect(errorComentario("x".repeat(301))).toContain("muy largo");
    expect(errorComentario(" " + "x".repeat(300) + " ")).toBe("");
  });
});

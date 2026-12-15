import { describe, expect, it } from "vitest";
import { MAX_ANUNCIO, MAX_TITULO, contadorAvisos, errorAnuncio, etiquetaAviso, ordenarAnuncios } from "./avisos";

describe("anuncios", () => {
  it("valida título y texto", () => {
    expect(errorAnuncio("", "x")).toMatch(/título/); expect(errorAnuncio("  ", "x")).toMatch(/título/);
    expect(errorAnuncio("a".repeat(MAX_TITULO + 1), "x")).toMatch(/muy largo/);
    expect(errorAnuncio("t", " ")).toMatch(/texto/); expect(errorAnuncio("t", "x".repeat(MAX_ANUNCIO + 1))).toMatch(/muy largo/);
    expect(errorAnuncio("a".repeat(MAX_TITULO), "x".repeat(MAX_ANUNCIO))).toBeNull();
  });
  it("fijados primero y luego los más nuevos", () => {
    const l = [{ id: 1, fijado: false, creado_en: "2026-12-10" }, { id: 2, fijado: true, creado_en: "2026-12-01" }, { id: 3, fijado: false, creado_en: "2026-12-12" }];
    expect(ordenarAnuncios(l).map((x) => x.id)).toEqual([2, 3, 1]); expect(l[0].id).toBe(1);
  });
});
describe("campanita", () => {
  it("contador: vacío si no hay o si está silenciada, 9+ si son muchos", () => {
    expect(contadorAvisos(0, false)).toBe(""); expect(contadorAvisos(3, true)).toBe(""); expect(contadorAvisos(3, false)).toBe("3");
    expect(contadorAvisos(9, false)).toBe("9"); expect(contadorAvisos(10, false)).toBe("9+");
  });
  it("etiquetas por tipo, con valor por defecto y sin heredar propiedades", () => {
    expect(etiquetaAviso("nota")).toContain("Nota"); expect(etiquetaAviso("raro")).toContain("Aviso"); expect(etiquetaAviso("constructor")).toContain("Aviso");
  });
});

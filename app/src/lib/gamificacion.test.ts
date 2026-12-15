import { describe, expect, it, vi } from "vitest";
import { AVATARES, AVATARES_DOCENTE, COLORES_NIVEL, TITULOS, avatarDe, colorDeNivel, esAvatarDocente, grupoDeNivel, iconoLogro, logrosSinVer, nivelDeXp, resumenLogros, textoValor, tituloDeNivel } from "./gamificacion";

describe("niveles", () => {
  it("500 XP por nivel, empieza en 1", () => {
    expect(nivelDeXp(0).nivel).toBe(1); expect(nivelDeXp(499).nivel).toBe(1); expect(nivelDeXp(500).nivel).toBe(2); expect(nivelDeXp(1250)).toEqual({ nivel: 3, enNivel: 250 });
  });
  it("30 títulos, sin repetidos, y el nivel pasado de 30 queda en el último", () => {
    expect(TITULOS).toHaveLength(30); expect(new Set(TITULOS).size).toBe(30);
    expect(tituloDeNivel(1)).toBe("Aprendiz"); expect(tituloDeNivel(30)).toBe("Leyenda eterna"); expect(tituloDeNivel(99)).toBe("Leyenda eterna"); expect(tituloDeNivel(0)).toBe("Aprendiz");
  });
  it("el color cambia cada 3 niveles", () => {
    expect([1, 2, 3].map(grupoDeNivel)).toEqual([0, 0, 0]); expect(grupoDeNivel(4)).toBe(1); expect(colorDeNivel(3)).toBe(colorDeNivel(1)); expect(colorDeNivel(4)).not.toBe(colorDeNivel(3));
    expect(colorDeNivel(31)).toBe(COLORES_NIVEL[0]); // da la vuelta
  });
});
describe("avatares e íconos", () => {
  it("avatar desconocido cae en el primero; los de docente se reconocen", () => {
    expect(avatarDe("zzz")).toBe(AVATARES[0]); expect(avatarDe("d2").id).toBe("d2"); expect(esAvatarDocente("d6")).toBe(true); expect(esAvatarDocente("a1")).toBe(false); expect(esAvatarDocente("d7")).toBe(false);
    expect(AVATARES).toHaveLength(12); expect(AVATARES_DOCENTE).toHaveLength(6);
  });
  it("ícono desconocido o heredado de Object no rompe", () => {
    expect(iconoLogro("fuego")).toBe("🔥"); expect(iconoLogro("toString")).toBe("⭐"); expect(iconoLogro(null)).toBe("⭐");
  });
});
describe("textos", () => {
  it("valores del ranking", () => {
    expect(textoValor("asistencia", 80)).toBe("80 %"); expect(textoValor("asistencia", 82.5)).toBe("82,5 %"); expect(textoValor("racha", 7)).toBe("7 días"); expect(textoValor("logros", 3)).toBe("3");
  });
  it("cuenta logros sin ver y ganados", () => {
    const l = [{ ganado: true, visto: false }, { ganado: true, visto: true }, { ganado: false, visto: null }] as never[];
    expect(logrosSinVer(l)).toBe(1); expect(resumenLogros(l)).toEqual({ ganados: 2, total: 3 });
  });
});
vi.mock("./supabase", () => ({ supabase: { rpc: async () => { throw new Error("sin red"); } } }));
describe("rpcSeguro", () => {
  it("una excepción no se propaga", async () => {
    const { rpcSeguro } = await import("./gamificacion");
    expect(await rpcSeguro("x")).toEqual({ data: null, error: true });
  });
});

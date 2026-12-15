import { describe, expect, it } from "vitest";
import { notaFinal, porBimestre, promedioGeneral } from "./notas";

describe("nota final", () => {
  it("es el promedio de los bimestres con nota, con un decimal", () => {
    expect(notaFinal([8, 9, null, null])).toBe(8.5);
    expect(notaFinal([7, 8, 9, 10])).toBe(8.5);
    expect(notaFinal([6, 7, 7])).toBe(6.7);
  });
  it("sin ninguna nota no hay final", () => {
    expect(notaFinal([])).toBeNull(); expect(notaFinal([null, undefined])).toBeNull();
  });
  it("una sola nota es la final", () => { expect(notaFinal([null, 9])).toBe(9); });
  it("el promedio general usa las finales que existen", () => {
    expect(promedioGeneral([8, null, 9])).toBe(8.5); expect(promedioGeneral([null, null])).toBeNull();
  });
});

describe("agrupar notas", () => {
  const filas = [
    { materia_id: "m1", estudiante_id: "u1", bimestre: 1, nota: 8, manual: false },
    { materia_id: "m1", estudiante_id: "u2", bimestre: 1, nota: 5, manual: true },
    { materia_id: "m2", estudiante_id: "u1", bimestre: 1, nota: 9, manual: false },
    { materia_id: "m1", estudiante_id: "u1", bimestre: 3, nota: 7, manual: true },
    { materia_id: "m1", estudiante_id: "u1", bimestre: 5, nota: 10, manual: false },
  ];
  it("separa por materia y por estudiante, y descarta bimestres inválidos", () => {
    expect(Object.keys(porBimestre(filas, "m1", "u1"))).toEqual(["1", "3"]);
    expect(porBimestre(filas, "m1", "u1")[3].nota).toBe(7);
    expect(porBimestre(filas, "m1", "u2")[1].manual).toBe(true);
    expect(Object.keys(porBimestre(filas, "m2", "u1"))).toEqual(["1"]);
  });
  it("sin indicar estudiante junta todos los de la materia", () => {
    expect(Object.keys(porBimestre(filas, "m1"))).toEqual(["1", "3"]);
  });
});

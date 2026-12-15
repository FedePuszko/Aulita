import { describe, expect, it } from "vitest";
import { MAX_DIAS_AVISO, armarEventos, bimestreDe, deIso, diaSemana, errorAviso, esIso, eventosDe, eventosEntre, fechaCorta, fechaLarga, grillaMes, lunesDe, porcentajeTexto, rangoBimestre, resumenAsistencia, semanaDe, sumarDias } from "./calendario";

describe("fechas", () => {
  it("valida fechas reales", () => {
    expect(esIso("2026-12-14")).toBe(true); expect(esIso("2026-02-30")).toBe(false); expect(esIso("2026-13-01")).toBe(false);
    expect(esIso("14/12/2026")).toBe(false); expect(esIso("")).toBe(false); expect(esIso(null)).toBe(false);
  });
  it("suma días cruzando mes, año y bisiesto", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02"); expect(sumarDias("2028-02-28", 1)).toBe("2028-02-29"); expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("día de la semana con lunes en 0", () => {
    expect(diaSemana("2026-12-14")).toBe(0); expect(diaSemana("2026-12-19")).toBe(5); expect(diaSemana("2026-12-20")).toBe(6);
    expect(lunesDe("2026-12-20")).toBe("2026-12-14"); expect(lunesDe("2026-12-14")).toBe("2026-12-14");
  });
  it("semana de lunes a domingo", () => {
    const s = semanaDe("2026-12-17"); expect(s[0]).toBe("2026-12-14"); expect(s[6]).toBe("2026-12-20"); expect(s).toHaveLength(7);
  });
  it("textos", () => {
    expect(fechaLarga("2026-12-14")).toBe("lunes 14 de diciembre"); expect(fechaCorta("2026-03-05")).toBe("05/03"); expect(fechaLarga("x")).toBe("");
    expect(deIso("2026-12-14").getHours()).toBe(12);
  });
});

describe("grilla del mes", () => {
  it("diciembre 2026: empieza martes y tiene 31 días", () => {
    const g = grillaMes(2026, 11);
    expect(g.every((s) => s.length === 7)).toBe(true);
    expect(g[0].slice(0, 1)).toEqual([null]); expect(g[0][1]).toBe("2026-12-01");
    expect(g.flat().filter(Boolean)).toHaveLength(31); expect(g.flat().filter(Boolean).pop()).toBe("2026-12-31");
  });
  it("febrero bisiesto tiene 29 días y un mes que empieza lunes no deja huecos al inicio", () => {
    expect(grillaMes(2028, 1).flat().filter(Boolean)).toHaveLength(29);
    expect(grillaMes(2026, 5)[0][0]).toBe("2026-06-01"); // 1 de junio de 2026 es lunes
  });
});

describe("bimestres", () => {
  it("los asigna por mes", () => {
    expect([ "2026-03-10", "2026-04-30", "2026-05-01", "2026-06-30", "2026-07-01", "2026-09-30", "2026-10-01", "2026-12-31", "2026-01-15"].map(bimestreDe)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 1]);
  });
  it("rango del bimestre incluye el último día", () => {
    expect(rangoBimestre(2, 2026)).toEqual({ desde: "2026-05-01", hasta: "2026-06-30" }); expect(rangoBimestre(4, 2026).hasta).toBe("2026-12-31");
    expect(rangoBimestre(9, 2026).desde).toBe("2026-10-01"); // fuera de rango: se acota
  });
});

describe("asistencia", () => {
  it("presente y tarde cuentan, ausente no, justificada no entra en la cuenta", () => {
    const r = resumenAsistencia([{ estado: "P" }, { estado: "P" }, { estado: "T" }, { estado: "A" }, { estado: "J" }, { estado: "J" }]);
    expect(r).toMatchObject({ P: 2, T: 1, A: 1, J: 2, registros: 6, porcentaje: 75 });
  });
  it("redondea a un decimal y sin registros no hay porcentaje", () => {
    expect(resumenAsistencia([{ estado: "P" }, { estado: "A" }, { estado: "A" }]).porcentaje).toBe(33.3);
    expect(resumenAsistencia([]).porcentaje).toBeNull(); expect(resumenAsistencia([{ estado: "J" }]).porcentaje).toBeNull();
  });
  it("ignora estados desconocidos, incluidos los heredados", () => {
    expect(resumenAsistencia([{ estado: "constructor" }, { estado: "X" }]).registros).toBe(0);
  });
  it("texto del porcentaje con coma", () => { expect(porcentajeTexto(87.5)).toBe("87,5 %"); expect(porcentajeTexto(100)).toBe("100 %"); expect(porcentajeTexto(null)).toBe("—"); });
});

describe("aviso de falta o tarde", () => {
  const hoy = "2026-12-14";
  it("acepta de hoy hasta 14 días", () => {
    expect(errorAviso(hoy, hoy, "falta")).toBeNull(); expect(errorAviso(sumarDias(hoy, MAX_DIAS_AVISO), hoy, "tarde")).toBeNull();
  });
  it("rechaza pasado, lejano, vacío y tipo raro", () => {
    expect(errorAviso("2026-12-13", hoy, "falta")).toMatch(/pasó/); expect(errorAviso(sumarDias(hoy, 15), hoy, "falta")).toMatch(/14 días/);
    expect(errorAviso("", hoy, "falta")).toMatch(/día/); expect(errorAviso(hoy, hoy, "enfermo")).toMatch(/faltás/);
  });
});

describe("eventos", () => {
  const materias = [{ id: "m1", nombre: "Programación", color: "lila" }, { id: "m2", nombre: "Electrónica", color: "menta" }];
  const e = armarEventos({
    materias,
    tareas: [{ titulo: "TP1", fecha_limite: "2026-12-18", materia_id: "m1" }, { titulo: "Sin fecha", fecha_limite: null, materia_id: "m1" }],
    sinClase: [{ fecha: "2026-12-18", motivo: "Paro" }],
    asistencias: [{ materia_id: "m2", fecha: "2026-12-14", estado: "T" }, { materia_id: "m2", fecha: "2026-12-15", estado: "raro" }],
    avisos: [{ materia_id: "m1", fecha: "2026-12-18", tipo: "falta" }],
  });
  it("arma los eventos válidos y descarta los incompletos", () => {
    expect(e).toHaveLength(4); expect(e.map((x) => x.titulo)).toContain("Tarde"); expect(e.some((x) => x.titulo === "Sin fecha")).toBe(false);
  });
  it("ordena por fecha y, dentro del día, sin clases primero y tareas al final", () => {
    expect(eventosDe(e, "2026-12-18").map((x) => x.tipo)).toEqual(["sin_clase", "aviso", "tarea"]);
    expect(e[0].fecha).toBe("2026-12-14");
  });
  it("lleva materia y color", () => { expect(eventosDe(e, "2026-12-14")[0]).toMatchObject({ detalle: "Electrónica", color: "menta" }); });
  it("filtra por rango, con los bordes incluidos", () => {
    expect(eventosEntre(e, "2026-12-14", "2026-12-14")).toHaveLength(1); expect(eventosEntre(e, "2026-12-15", "2026-12-17")).toHaveLength(0); expect(eventosEntre(e, "2026-12-14", "2026-12-18")).toHaveLength(4);
  });
});

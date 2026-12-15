import { describe, expect, it } from "vitest";
import { errorMensajeForo, MAX_FORO } from "./foro";
import { aJson, armarRespuestas, errorPreguntas, errorRespuestas, preguntaNueva, textoResultado, type PreguntaEd, type PreguntaVista } from "./cuestionario";
import { claveABytes, TEXTO_PUSH } from "./push";

describe("foro", () => {
  it("acepta mensajes normales", () => { expect(errorMensajeForo("¿Cómo era el ejercicio 3?")).toBeNull(); });
  it.each(["mirá https://x.com", "entrá a www.sitio.ar", "es meet.google.com/abc", "escribime a ana@mail.com", "llamame al 11 5555 1234", "hola.com"])("rechaza %s", (t) => { expect(errorMensajeForo(t)).not.toBeNull(); });
  it("rechaza vacío y largo", () => { expect(errorMensajeForo("   ")).not.toBeNull(); expect(errorMensajeForo("a".repeat(MAX_FORO + 1))).not.toBeNull(); expect(errorMensajeForo("a".repeat(MAX_FORO))).toBeNull(); });
});

describe("cuestionario", () => {
  const ok: PreguntaEd = { tipo: "multiple", enunciado: "¿2+2?", opciones: [{ texto: "4", correcta: true }, { texto: "5", correcta: false }] };
  it("valida preguntas", () => {
    expect(errorPreguntas([ok, { ...preguntaNueva("desarrollo"), enunciado: "Explicá" }])).toBeNull();
    expect(errorPreguntas([{ ...ok, enunciado: " " }])).toMatch(/enunciado/);
    expect(errorPreguntas([{ ...ok, opciones: [ok.opciones[0]] }])).toMatch(/2 a 6/);
    expect(errorPreguntas([{ ...ok, opciones: [{ texto: "a", correcta: true }, { texto: "b", correcta: true }] }])).toMatch(/una opción correcta/);
    expect(errorPreguntas([{ ...ok, opciones: [{ texto: "a", correcta: false }, { texto: "b", correcta: false }] }])).toMatch(/una opción correcta/);
    expect(errorPreguntas(Array(31).fill(ok))).toMatch(/30/);
  });
  it("aJson no manda opciones en desarrollo", () => { expect(aJson([{ ...preguntaNueva("desarrollo"), enunciado: " x " }])).toEqual([{ tipo: "desarrollo", enunciado: "x" }]); });
  const vs: PreguntaVista[] = [
    { pregunta: "p1", orden: 1, tipo: "multiple", enunciado: "a", opciones: [{ id: "o1", texto: "x" }] },
    { pregunta: "p2", orden: 2, tipo: "desarrollo", enunciado: "b", opciones: [] },
  ];
  it("valida respuestas y arma el envío", () => {
    expect(errorRespuestas(vs, {})).toMatch(/opción/);
    expect(errorRespuestas(vs, { p1: { opcion: "o1" } })).toMatch(/respuesta/);
    const r = { p1: { opcion: "o1" }, p2: { texto: " listo " } };
    expect(errorRespuestas(vs, r)).toBeNull();
    expect(armarRespuestas(vs, r)).toEqual([{ pregunta: "p1", opcion: "o1" }, { pregunta: "p2", texto: "listo" }]);
  });
  it("textos de resultado", () => {
    expect(textoResultado({ estado: "completa", aciertos: 3, total: 4, nota: 7.5 })).toBe("Acertaste 3 de 4. Tu nota: 7,5.");
    expect(textoResultado({ estado: "entregada", aciertos: 1, total: 1, nota: null })).toMatch(/profe corrige/);
  });
});

describe("push", () => {
  it("convierte la clave base64url", () => { expect([...claveABytes("AQID")]).toEqual([1, 2, 3]); expect(claveABytes("-_8").length).toBe(2); });
  it("tiene texto para cada estado", () => { expect(Object.keys(TEXTO_PUSH).sort()).toEqual(["activo", "bloqueado", "desactivado", "no_soportado", "sin_configurar"]); });
});

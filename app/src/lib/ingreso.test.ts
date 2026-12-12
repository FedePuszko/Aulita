import { describe, expect, it, vi } from "vitest";
import { anotarse, cambiarPin, entrar, reiniciarPin } from "./ingreso";
import { errorApodo, errorCodigo, errorPin } from "./validar";

const cfg = (f: typeof fetch) => ({ url: "https://p.supabase.co", claveAnon: "ANON", fetch: f });
const resp = (estado: number, cuerpo: unknown) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado })) as unknown as typeof fetch;

describe("cliente del ingreso", () => {
  it("entrar manda la acción y devuelve la sesión", async () => {
    const f = resp(200, { sesion: { access_token: "a", refresh_token: "r", expires_in: 3600 }, debe_elegir_pin: true });
    const r = await entrar(cfg(f), { codigo: "ABCD-1234", apodo: "Luna", pin: "4821" });
    expect(r).toMatchObject({ ok: true, data: { debe_elegir_pin: true } });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://p.supabase.co/functions/v1/ingreso");
    expect(JSON.parse(init.body as string)).toEqual({ accion: "entrar", codigo: "ABCD-1234", apodo: "Luna", pin: "4821" });
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ANON");
  });
  it("los pedidos con sesión usan el token del usuario, no la clave anon", async () => {
    const f = resp(200, { ok: true, sesion: { access_token: "n", refresh_token: "r", expires_in: 1 } });
    await cambiarPin(cfg(f), "TOKEN", { pin_actual: "4821", pin_nuevo: "7391" });
    expect(((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: "Bearer TOKEN" });
    const g = resp(200, { pin_temporal: "5927", vence_en_horas: 24 });
    expect(await reiniciarPin(cfg(g), "TOKEN", "id-1")).toMatchObject({ ok: true, data: { pin_temporal: "5927" } });
  });
  it("muestra el mensaje del servidor cuando falla", async () => {
    expect(await anotarse(cfg(resp(409, { error: "Ese apodo ya está en uso en este curso" })), { codigo: "A", apodo: "Luna", pin: "4821" }))
      .toEqual({ ok: false, estado: 409, error: "Ese apodo ya está en uso en este curso" });
  });
  it("mensaje genérico si la respuesta no es JSON o sin conexión", async () => {
    const rota = vi.fn(async () => new Response("<html>", { status: 502 })) as unknown as typeof fetch;
    expect(await entrar(cfg(rota), { codigo: "A", apodo: "B", pin: "1" })).toMatchObject({ ok: false, estado: 502, error: "Algo salió mal. Probá de nuevo." });
    const sinRed = vi.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    expect(await entrar(cfg(sinRed), { codigo: "A", apodo: "B", pin: "1" })).toMatchObject({ ok: false, estado: 0 });
  });
});

describe("validaciones de pantalla (mismas reglas que el servidor)", () => {
  it("PIN", () => { for (const p of ["0000", "1234", "12", "abcd"]) expect(errorPin(p)).not.toBe(""); expect(errorPin("4821")).toBe(""); });
  it("apodo y código", () => {
    expect(errorApodo("ab")).not.toBe(""); expect(errorApodo("Luna_9")).toBe("");
    expect(errorCodigo("ABCD-1234")).toBe(""); expect(errorCodigo("a;b")).not.toBe("");
  });
});

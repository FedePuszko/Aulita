import type { ReactNode } from "react";

export function Marco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="marco">
      <header className="cab"><span className="logo" aria-hidden>A</span><h1>{titulo}</h1></header>
      <section className="tarjeta">{children}</section>
    </main>
  );
}
export const Aviso = ({ tipo, children }: { tipo: "error" | "info" | "ok"; children: ReactNode }) =>
  <p className={`aviso ${tipo}`} role={tipo === "error" ? "alert" : "status"}>{children}</p>;

export function Campo(p: { etiqueta: string; valor: string; onCambio(v: string): void; error?: string; tipo?: string; pin?: boolean; auto?: string; max?: number }) {
  return (
    <label className="campo">
      <span>{p.etiqueta}</span>
      <input
        value={p.valor} type={p.pin ? "password" : p.tipo ?? "text"} inputMode={p.pin ? "numeric" : undefined}
        maxLength={p.pin ? 4 : p.max} autoComplete={p.auto ?? "off"} autoCapitalize="off" spellCheck={false}
        onChange={(e) => p.onCambio(p.pin ? e.target.value.replace(/\D/g, "") : e.target.value)}
        aria-invalid={Boolean(p.error)}
      />
      {p.error ? <small className="err">{p.error}</small> : null}
    </label>
  );
}

import { useState, type FormEvent } from "react";
import { anotarse, entrar } from "../lib/ingreso";
import { CLAVE_ANON, URL_SUPABASE, supabase } from "../lib/supabase";
import { errorApodo, errorCodigo, errorPin } from "../lib/validar";
import { useSesion } from "../sesion";
import { Aviso, Campo, Marco } from "./Marco";

const cfg = () => ({ url: URL_SUPABASE!, claveAnon: CLAVE_ANON! });
type Modo = "entrar" | "anotarme" | "docente";

export function Ingresar() {
  const { estado } = useSesion();
  const [modo, setModo] = useState<Modo>("entrar");
  if (estado.tipo === "docente_2fa") return <Docente2FA />;
  return (
    <Marco titulo="Aulita">
      <div className="pestanas" role="tablist">
        {(["entrar", "anotarme", "docente"] as Modo[]).map((m) => (
          <button key={m} role="tab" aria-selected={modo === m} className={modo === m ? "on" : ""} onClick={() => setModo(m)}>
            {m === "entrar" ? "Entrar" : m === "anotarme" ? "Anotarme" : "Soy docente"}
          </button>
        ))}
      </div>
      {modo === "docente" ? <FormDocente /> : <FormEstudiante modo={modo} cambiarModo={setModo} />}
    </Marco>
  );
}

function FormEstudiante({ modo, cambiarModo }: { modo: "entrar" | "anotarme"; cambiarModo(m: Modo): void }) {
  const { tomarSesion } = useSesion();
  const [codigo, setCodigo] = useState(""); const [apodo, setApodo] = useState(""); const [pin, setPin] = useState("");
  const [ver, setVer] = useState(false); const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(""); const [listo, setListo] = useState("");
  const e = { codigo: ver ? errorCodigo(codigo) : "", apodo: ver ? errorApodo(apodo) : "", pin: ver ? errorPin(pin) : "" };

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setVer(true); setError(""); setListo("");
    if (errorCodigo(codigo) || errorApodo(apodo) || errorPin(pin)) return;
    setOcupado(true);
    const datos = { codigo: codigo.trim().toUpperCase(), apodo: apodo.trim(), pin };
    if (modo === "anotarme") {
      const r = await anotarse(cfg(), datos);
      setOcupado(false);
      if (!r.ok) return setError(r.error);
      setListo(r.data.mensaje); setPin(""); setVer(false); cambiarModo("entrar");
    } else {
      const r = await entrar(cfg(), datos);
      if (!r.ok) { setOcupado(false); setPin(""); return setError(r.error); }
      await tomarSesion(r.data.sesion, r.data.debe_elegir_pin);
    }
  }
  return (
    <form onSubmit={enviar} noValidate>
      <Campo etiqueta="Código del curso" valor={codigo} onCambio={setCodigo} error={e.codigo} max={20} />
      <Campo etiqueta="Tu apodo" valor={apodo} onCambio={setApodo} error={e.apodo} max={20} auto="username" />
      <Campo etiqueta="PIN (4 números)" valor={pin} onCambio={setPin} error={e.pin} pin auto={modo === "entrar" ? "current-password" : "new-password"} />
      {listo ? <Aviso tipo="ok">{listo}</Aviso> : null}
      {error ? <Aviso tipo="error">{error}</Aviso> : null}
      <button className="btn" disabled={ocupado}>{ocupado ? "Un momento…" : modo === "entrar" ? "Entrar" : "Anotarme"}</button>
      {modo === "anotarme" ? <p className="suave">Usá un apodo, no tu nombre real. Tu profe tiene que aprobar tu ingreso.</p> : null}
    </form>
  );
}

function FormDocente() {
  const { recargar } = useSesion();
  const [mail, setMail] = useState(""); const [clave, setClave] = useState("");
  const [ocupado, setOcupado] = useState(false); const [error, setError] = useState("");
  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setError(""); setOcupado(true);
    const { error: err } = await supabase!.auth.signInWithPassword({ email: mail.trim(), password: clave });
    setOcupado(false);
    if (err) return setError("Correo o contraseña incorrectos.");
    await recargar();
  }
  return (
    <form onSubmit={enviar}>
      <Campo etiqueta="Correo" valor={mail} onCambio={setMail} tipo="email" auto="username" />
      <Campo etiqueta="Contraseña" valor={clave} onCambio={setClave} tipo="password" auto="current-password" />
      {error ? <Aviso tipo="error">{error}</Aviso> : null}
      <button className="btn" disabled={ocupado}>{ocupado ? "Un momento…" : "Continuar"}</button>
    </form>
  );
}

function Docente2FA() {
  const { recargar, salir } = useSesion();
  const [codigo, setCodigo] = useState(""); const [error, setError] = useState(""); const [ocupado, setOcupado] = useState(false);
  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setError(""); setOcupado(true);
    const f = await supabase!.auth.mfa.listFactors();
    const factor = f.data?.totp.find((x) => x.status === "verified");
    if (!factor) { setOcupado(false); return setError("Tu cuenta todavía no tiene segundo factor. Pedile a quien administra el proyecto que lo active."); }
    const r = await supabase!.auth.mfa.challengeAndVerify({ factorId: factor.id, code: codigo.trim() });
    setOcupado(false);
    if (r.error) return setError("El código no es correcto o venció.");
    await recargar();
  }
  return (
    <Marco titulo="Segundo factor">
      <form onSubmit={enviar}>
        <Campo etiqueta="Código de tu app de autenticación (6 números)" valor={codigo} onCambio={(v) => setCodigo(v.replace(/\D/g, ""))} max={6} auto="one-time-code" />
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        <button className="btn" disabled={ocupado || codigo.length !== 6}>Verificar</button>
        <button type="button" className="btn sec" onClick={salir}>Cancelar</button>
      </form>
    </Marco>
  );
}

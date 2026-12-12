import { useState, type FormEvent } from "react";
import { cambiarPin } from "../lib/ingreso";
import { CLAVE_ANON, URL_SUPABASE, supabase } from "../lib/supabase";
import { errorPin } from "../lib/validar";
import { useSesion } from "../sesion";
import { Aviso, Campo, Marco } from "./Marco";

export function ElegirPin() {
  const { tomarSesion, salir } = useSesion();
  const [actual, setActual] = useState(""); const [nuevo, setNuevo] = useState(""); const [repetido, setRepetido] = useState("");
  const [ver, setVer] = useState(false); const [error, setError] = useState(""); const [ocupado, setOcupado] = useState(false);
  const errNuevo = ver ? errorPin(nuevo) || (nuevo === actual ? "Elegí un PIN distinto del temporal" : "") : "";
  const errRep = ver && nuevo !== repetido ? "No coinciden" : "";

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setVer(true); setError("");
    if (errorPin(actual) || errorPin(nuevo) || nuevo === actual || nuevo !== repetido) return;
    const { data } = await supabase!.auth.getSession();
    if (!data.session) return setError("Tu sesión venció. Entrá de nuevo con el PIN temporal.");
    setOcupado(true);
    const r = await cambiarPin({ url: URL_SUPABASE!, claveAnon: CLAVE_ANON! }, data.session.access_token, { pin_actual: actual, pin_nuevo: nuevo });
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    await tomarSesion(r.data.sesion, false);
  }
  return (
    <Marco titulo="Elegí tu PIN">
      <Aviso tipo="info">Entraste con un PIN temporal. Elegí uno propio de 4 números que puedas recordar.</Aviso>
      <form onSubmit={enviar} noValidate>
        <Campo etiqueta="PIN temporal" valor={actual} onCambio={setActual} pin error={ver ? errorPin(actual) : ""} />
        <Campo etiqueta="PIN nuevo" valor={nuevo} onCambio={setNuevo} pin error={errNuevo} auto="new-password" />
        <Campo etiqueta="Repetí el PIN nuevo" valor={repetido} onCambio={setRepetido} pin error={errRep} auto="new-password" />
        {error ? <Aviso tipo="error">{error}</Aviso> : null}
        <button className="btn" disabled={ocupado}>{ocupado ? "Un momento…" : "Guardar PIN"}</button>
        <button type="button" className="btn sec" onClick={salir}>Salir</button>
      </form>
    </Marco>
  );
}

import { configurado } from "./lib/supabase";
import { useSesion } from "./sesion";
import { Ingresar } from "./pantallas/Ingresar";
import { Docente } from "./pantallas/Docente";
import { ElegirPin } from "./pantallas/ElegirPin";
import { Marco, Aviso } from "./pantallas/Marco";
import { Inicio } from "./pantallas/Inicio";

export function App() {
  const { estado, salir } = useSesion();
  if (!configurado) {
    return <Marco titulo="Falta configurar"><Aviso tipo="error">Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Copiá <code>.env.example</code> a <code>.env.local</code> y completalo.</Aviso></Marco>;
  }
  switch (estado.tipo) {
    case "cargando": return <Marco titulo="Aulita"><p className="suave">Cargando…</p></Marco>;
    case "afuera": case "docente_2fa": return <Ingresar />;
    case "sin_rol":
      return <Marco titulo="Cuenta sin permisos"><Aviso tipo="error">Esta cuenta no está habilitada. Avisale a tu profe.</Aviso><button className="btn sec" onClick={salir}>Salir</button></Marco>;
    case "docente": return <Docente />;
    case "estudiante":
      if (estado.baja) return <Marco titulo="Cuenta dada de baja"><Aviso tipo="error">Tu profe dio de baja esta cuenta.</Aviso><button className="btn sec" onClick={salir}>Salir</button></Marco>;
      if (estado.debePin) return <ElegirPin />;
      if (!estado.aprobado) return <Marco titulo={`¡Hola, ${estado.apodo}!`}><Aviso tipo="info">Tu profe todavía tiene que aprobar tu ingreso. Volvé a entrar en un rato.</Aviso><button className="btn sec" onClick={salir}>Salir</button></Marco>;
      return <Inicio />;
  }
}

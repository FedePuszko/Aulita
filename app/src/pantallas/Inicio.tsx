import { useSesion } from "../sesion";
import { Aviso, Marco } from "./Marco";

export function Inicio() {
  const { estado, salir } = useSesion();
  const apodo = estado.tipo === "estudiante" ? estado.apodo : "";
  return (
    <Marco titulo={`¡Hola, ${apodo}!`}>
      <div className="nivel"><span>Nivel 1</span><div className="barra"><i style={{ width: "0%" }} /></div><small>0 / 500 XP</small></div>
      <Aviso tipo="info">Acá van a aparecer tus tareas, notas y avisos (etapa 1, en construcción).</Aviso>
      <button className="btn sec" onClick={salir}>Salir</button>
    </Marco>
  );
}

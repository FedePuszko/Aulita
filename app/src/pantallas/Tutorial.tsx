import { useState } from "react";
import { PASOS_TUTORIAL } from "../lib/gamificacion";

export function Tutorial({ onTerminar }: { onTerminar(): void }) {
  const [i, setI] = useState(0);
  const p = PASOS_TUTORIAL[i];
  const ultimo = i === PASOS_TUTORIAL.length - 1;
  return (
    <div className="tutorial" role="dialog" aria-modal="true" aria-label="Tutorial">
      <div className="tutorial-caja">
        <small className="suave">Paso {i + 1} de {PASOS_TUTORIAL.length}</small>
        <h2>{p.titulo}</h2>
        <p>{p.texto}</p>
        <div className="fila">
          <button className="btn chico sec" onClick={onTerminar}>Saltar</button>
          {i > 0 ? <button className="btn chico sec" onClick={() => setI(i - 1)}>Anterior</button> : null}
          <button className="btn chico" onClick={() => (ultimo ? onTerminar() : setI(i + 1))}>{ultimo ? "Listo" : "Siguiente"}</button>
        </div>
      </div>
    </div>
  );
}

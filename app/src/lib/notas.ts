// Notas por bimestre y final. La base guarda la nota de cada bimestre; la final es el promedio de los bimestres que ya tienen nota.
export const BIMESTRES = [1, 2, 3, 4] as const;

export type NotaBimestre = { materia_id: string; estudiante_id?: string; bimestre: number; nota: number; manual: boolean };

const redondear = (n: number) => Math.round(n * 10) / 10;

export function notaFinal(notas: (number | null | undefined)[]): number | null {
  const v = notas.filter((n): n is number => typeof n === "number" && !Number.isNaN(n));
  return v.length === 0 ? null : redondear(v.reduce((a, n) => a + n, 0) / v.length);
}

// De una lista de filas de la base arma { bimestre: fila } para una materia (y un estudiante, si se indica).
export function porBimestre(filas: NotaBimestre[], materia: string, estudiante?: string): Record<number, NotaBimestre> {
  const r: Record<number, NotaBimestre> = {};
  for (const f of filas) {
    if (f.materia_id === materia && (estudiante === undefined || f.estudiante_id === estudiante) && f.bimestre >= 1 && f.bimestre <= 4) r[f.bimestre] = f;
  }
  return r;
}

export const promedioGeneral = (finales: (number | null)[]) => notaFinal(finales);

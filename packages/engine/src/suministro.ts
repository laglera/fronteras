import { VECINOS, type JugadorId, type Tablero, type TerritorioId } from '@fronteras/shared';
import { aliadoDe } from './pactos';
import { jugadorDe } from './tablero';

/** Territorios propios conectados con la capital por territorios propios o del aliado. */
export function territoriosConSuministro(
  tablero: Tablero,
  jugadorId: JugadorId,
): Set<TerritorioId> {
  const { capital } = jugadorDe(tablero, jugadorId);
  if (capital === null || tablero.territorios[capital].dueno !== jugadorId) return new Set();

  const aliado = aliadoDe(tablero, jugadorId);
  const visitados = new Set<TerritorioId>([capital]);
  // Un Set se puede ampliar mientras se recorre: hace de cola.
  for (const id of visitados) {
    for (const vecino of VECINOS[id]) {
      const { dueno } = tablero.territorios[vecino];
      if (dueno === jugadorId || (aliado !== null && dueno === aliado)) visitados.add(vecino);
    }
  }
  return new Set([...visitados].filter((id) => tablero.territorios[id].dueno === jugadorId));
}

export function tieneSuministro(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
): boolean {
  return territoriosConSuministro(tablero, jugadorId).has(territorio);
}

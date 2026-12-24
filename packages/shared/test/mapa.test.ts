import { describe, expect, it } from 'vitest';
import {
  CONEXIONES,
  CONTINENTES,
  CONTINENTE_IDS,
  FRONTERAS,
  MAPA,
  RUTAS_MARITIMAS,
  SALIDAS,
  SALIDAS_POR_JUGADORES,
  TERRITORIO_IDS,
  VECINOS,
  sonVecinos,
  type TerritorioId,
} from '../src';

/** Territorios a los que se llega desde el primero sin salir de la lista. */
function alcanzables(territorios: readonly TerritorioId[]) {
  const vistos = new Set(territorios.slice(0, 1));
  for (const id of vistos) {
    for (const v of VECINOS[id]) if (territorios.includes(v)) vistos.add(v);
  }
  return vistos.size;
}

describe('mapa', () => {
  it('tiene 32 territorios distintos, con nombre único', () => {
    expect(new Set(TERRITORIO_IDS).size).toBe(32);
    expect(Object.keys(MAPA)).toHaveLength(32);
    expect(new Set(TERRITORIO_IDS.map((id) => MAPA[id].nombre)).size).toBe(32);
  });

  it('tiene 45 fronteras y 9 rutas marítimas, sin repetidas ni bucles', () => {
    expect([FRONTERAS.length, RUTAS_MARITIMAS.length]).toEqual([45, 9]);
    const claves = CONEXIONES.map(([a, b]) => [a, b].sort().join('|'));
    expect(new Set(claves).size).toBe(54);
    expect(CONEXIONES.every(([a, b]) => a !== b)).toBe(true);
  });

  it('las conexiones son simétricas y unen todo el mapa', () => {
    for (const a of TERRITORIO_IDS) {
      for (const b of TERRITORIO_IDS) expect(sonVecinos(a, b)).toBe(sonVecinos(b, a));
    }
    expect(TERRITORIO_IDS.flatMap((id) => VECINOS[id])).toHaveLength(108);
    expect(alcanzables(TERRITORIO_IDS)).toBe(32);
  });

  it('cada continente tiene los suyos y se recorre sin salir de él', () => {
    const cuantos = CONTINENTE_IDS.map((c) => CONTINENTES[c].territorios.length);
    expect(cuantos).toEqual([6, 4, 6, 6, 8, 2]);
    for (const { territorios } of Object.values(CONTINENTES)) {
      expect(alcanzables(territorios)).toBe(territorios.length);
    }
  });

  it('hay territorios de los tres tamaños', () => {
    const cuantos = [1, 2, 3].map(
      (terreno) => TERRITORIO_IDS.filter((id) => MAPA[id].terreno === terreno).length,
    );
    expect(cuantos).toEqual([7, 14, 11]);
  });
});

describe('salidas', () => {
  it.each([2, 4] as const)('con %i jugadores, nadie empieza tocando a otro', (jugadores) => {
    const bloques = SALIDAS_POR_JUGADORES[jugadores].map((id) => SALIDAS[id]);
    expect(new Set(bloques.flat()).size).toBe(4 * jugadores);
    for (const bloque of bloques) {
      expect(alcanzables(bloque)).toBe(4);
      const ajenos = bloques.filter((b) => b !== bloque).flat();
      for (const a of bloque) for (const b of ajenos) expect(sonVecinos(a, b)).toBe(false);
    }
  });

  it('nadie empieza con un continente entero', () => {
    for (const bloque of Object.values(SALIDAS)) {
      const suyos: readonly TerritorioId[] = bloque;
      for (const { territorios } of Object.values(CONTINENTES)) {
        expect(territorios.every((t) => suyos.includes(t))).toBe(false);
      }
    }
  });
});

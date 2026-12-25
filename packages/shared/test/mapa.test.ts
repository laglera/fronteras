import { describe, expect, it } from 'vitest';
import {
  CONEXIONES,
  CONTINENTES,
  CONTINENTE_IDS,
  FRONTERAS,
  MAPA,
  RUTAS_MARITIMAS,
  REPARTOS,
  TERRITORIO_IDS,
  VECINOS,
  sonVecinos,
  tropasQueDa,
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

  it('tiene 45 fronteras y 11 rutas marítimas, sin repetidas ni bucles', () => {
    expect([FRONTERAS.length, RUTAS_MARITIMAS.length]).toEqual([45, 11]);
    const claves = CONEXIONES.map(([a, b]) => [a, b].sort().join('|'));
    expect(new Set(claves).size).toBe(56);
    expect(CONEXIONES.every(([a, b]) => a !== b)).toBe(true);
  });

  it('las conexiones son simétricas y unen todo el mapa', () => {
    for (const a of TERRITORIO_IDS) {
      for (const b of TERRITORIO_IDS) expect(sonVecinos(a, b)).toBe(sonVecinos(b, a));
    }
    expect(TERRITORIO_IDS.flatMap((id) => VECINOS[id])).toHaveLength(112);
    expect(alcanzables(TERRITORIO_IDS)).toBe(32);
  });

  it('cada continente tiene los suyos y se recorre sin salir de él', () => {
    const cuantos = CONTINENTE_IDS.map((c) => CONTINENTES[c].territorios.length);
    expect(cuantos).toEqual([6, 4, 6, 6, 8, 2]);
    for (const { territorios } of Object.values(CONTINENTES)) {
      expect(alcanzables(territorios)).toBe(territorios.length);
    }
  });

  it('el Pacífico une las dos orillas del mapa', () => {
    expect(sonVecinos('alaska-y-canada-oeste', 'lejano-oriente')).toBe(true);
    expect(sonVecinos('australia', 'argentina-y-chile')).toBe(true);
  });

  it('11 territorios son grandes y dan 2 tropas; los otros 21 dan 1', () => {
    const cuantos = (tamano: string) => TERRITORIO_IDS.filter((id) => MAPA[id].tamano === tamano);
    expect([cuantos('grande').length, cuantos('pequeno').length]).toEqual([11, 21]);
    expect([tropasQueDa('siberia'), tropasQueDa('india')]).toEqual([2, 1]);
  });
});

describe.each([2, 4] as const)('repartos de %i jugadores', (cuantos) => {
  const zonasDe = (zonas: string) =>
    Array.from({ length: cuantos }, (_, z) =>
      TERRITORIO_IDS.filter((_id, i) => zonas[i] === String(z)),
    );

  it('todos cumplen las reglas', () => {
    for (const { zonas, extra } of REPARTOS[cuantos]) {
      expect(zonas).toHaveLength(32);
      expect(extra).toHaveLength(cuantos);
      expect(Math.max(...extra)).toBeLessThanOrEqual(6);
      for (const zona of zonasDe(zonas)) {
        expect(zona).toHaveLength(32 / cuantos);
        expect(alcanzables(zona)).toBe(zona.length);
        for (const { territorios } of Object.values(CONTINENTES)) {
          expect(territorios.every((t) => zona.includes(t))).toBe(false);
        }
      }
    }
  });

  it('hay variedad: ninguno se repite y ninguna zona sale en más del 15 %', () => {
    const lista = REPARTOS[cuantos];
    expect(lista.length).toBeGreaterThanOrEqual(cuantos === 4 ? 40 : 20);
    expect(new Set(lista.map((r) => r.zonas)).size).toBe(lista.length);
    const veces = new Map<string, number>();
    for (const { zonas } of lista) {
      for (const zona of zonasDe(zonas)) veces.set(zona.join(), (veces.get(zona.join()) ?? 0) + 1);
    }
    expect(Math.max(...veces.values()) / lista.length).toBeLessThanOrEqual(0.15);
  });
});

import { describe, expect, it } from 'vitest';
import {
  CONEXIONES,
  CUADRANTES,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  estaEnJuego,
  sonVecinos,
  vecinosEnJuego,
  type TerritorioId,
} from '../src';

describe('mapa', () => {
  it('tiene 24 territorios distintos, con nombre único', () => {
    expect(new Set(TERRITORIO_IDS).size).toBe(24);
    expect(Object.keys(MAPA)).toHaveLength(24);
    expect(new Set(TERRITORIO_IDS.map((id) => MAPA[id].nombre)).size).toBe(24);
  });

  it('tiene 40 conexiones, sin repetidas ni bucles', () => {
    const claves = CONEXIONES.map(([a, b]) => [a, b].sort().join('|'));
    expect(claves).toHaveLength(40);
    expect(new Set(claves).size).toBe(40);
    expect(CONEXIONES.every(([a, b]) => a !== b)).toBe(true);
  });

  it('las conexiones son simétricas', () => {
    for (const a of TERRITORIO_IDS) {
      for (const b of TERRITORIO_IDS) expect(sonVecinos(a, b)).toBe(sonVecinos(b, a));
    }
    expect(TERRITORIO_IDS.flatMap((id) => VECINOS[id])).toHaveLength(80);
  });

  it('todo el mapa está conectado', () => {
    const vistos = new Set(['no-a']);
    const cola = [...VECINOS['no-a']];
    for (let id = cola.pop(); id; id = cola.pop()) {
      if (vistos.has(id)) continue;
      vistos.add(id);
      cola.push(...VECINOS[id]);
    }
    expect(vistos.size).toBe(24);
  });

  it('los cuatro cuadrantes son equivalentes', () => {
    for (const p of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
      expect(new Set(CUADRANTES.map((c) => VECINOS[`${c}-${p}`].length)).size).toBe(1);
      expect(new Set(CUADRANTES.map((c) => MAPA[`${c}-${p}`].terreno)).size).toBe(1);
    }
  });

  it('la rejilla coloca cada territorio en su celda y las conexiones entre celdas contiguas', () => {
    const celdas = TERRITORIO_IDS.map((id) => `${MAPA[id].columna},${MAPA[id].fila}`);
    expect(new Set(celdas).size).toBe(24);
    const esquinas = CUADRANTES.map((c) => `${MAPA[`${c}-a`].columna},${MAPA[`${c}-a`].fila}`);
    expect(esquinas.sort()).toEqual(['0,0', '0,3', '5,0', '5,3']);
    for (const [a, b] of CONEXIONES) {
      expect(Math.abs(MAPA[a].columna - MAPA[b].columna)).toBeLessThanOrEqual(1);
      expect(Math.abs(MAPA[a].fila - MAPA[b].fila)).toBeLessThanOrEqual(1);
    }
  });

  it('reparte un cuadrante por jugador', () => {
    for (const n of [2, 3, 4] as const) {
      expect(new Set(CUADRANTES_POR_JUGADORES[n]).size).toBe(n);
    }
  });
});

describe('territorios en juego', () => {
  it('con 3 jugadores se cierra el sureste y quedan 18 territorios conectados', () => {
    const abiertos = TERRITORIO_IDS.filter((id) => estaEnJuego(3, id));
    expect(abiertos).toHaveLength(18);
    expect(abiertos.some((id) => id.startsWith('se'))).toBe(false);
    const vistos = new Set<TerritorioId>(['no-a']);
    for (const id of vistos) for (const vecino of vecinosEnJuego(3, id)) vistos.add(vecino);
    expect(vistos.size).toBe(18);
  });

  it('con 2 y 4 jugadores se usa el mapa entero', () => {
    for (const n of [2, 4]) {
      for (const id of TERRITORIO_IDS) {
        expect(estaEnJuego(n, id)).toBe(true);
        expect(vecinosEnJuego(n, id)).toEqual(VECINOS[id]);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  CONEXIONES,
  CONTINENTES,
  CONTINENTE_DE,
  CONTINENTE_IDS,
  CUADRANTES,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  sonVecinos,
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

  it('los cuatro cuadrantes tienen las mismas conexiones', () => {
    for (const p of ['a', 'b', 'c', 'd', 'e', 'f'] as const) {
      expect(new Set(CUADRANTES.map((c) => VECINOS[`${c}-${p}`].length)).size).toBe(1);
    }
  });

  it('hay 8 territorios de cada tamaño y todos están en un solo continente', () => {
    for (const terreno of [1, 2, 3]) {
      expect(TERRITORIO_IDS.filter((id) => MAPA[id].terreno === terreno)).toHaveLength(8);
    }
    const repartidos = CONTINENTE_IDS.flatMap((c) => CONTINENTES[c].territorios);
    expect([...repartidos].sort()).toEqual([...TERRITORIO_IDS].sort());
    for (const id of TERRITORIO_IDS) {
      expect(CONTINENTES[CONTINENTE_DE[id]].territorios).toContain(id);
    }
  });

  it('cada continente es una pieza: se recorre sin salir de él', () => {
    for (const { territorios } of Object.values(CONTINENTES)) {
      const vistos = new Set([territorios[0]!]);
      for (const id of vistos) {
        for (const v of VECINOS[id]) if (territorios.includes(v)) vistos.add(v);
      }
      expect(vistos.size).toBe(territorios.length);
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
    for (const n of [2, 4] as const) {
      expect(new Set(CUADRANTES_POR_JUGADORES[n]).size).toBe(n);
    }
  });
});

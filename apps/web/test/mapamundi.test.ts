import { CONTINENTES, CONTINENTE_IDS, sonVecinos, TERRITORIO_IDS } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import {
  cargarPaises,
  etiquetaDe,
  FRONTERAS_CERRADAS,
  MUNDO,
  RUTAS_MARITIMAS,
  TERRITORIOS,
} from '../src/mapa/datos';
import { masJunto } from '../src/mapa/Mapamundi';
import {
  cajasDe,
  chocan,
  colocarContinentes,
  colocarPaises,
  nombresQueCaben,
} from '../src/mapa/rotulos';

const visible = ([x, y]: readonly [number, number]) =>
  x >= MUNDO.x1 && x <= MUNDO.x2 && y >= MUNDO.y1 && y <= MUNDO.y2;

describe('datos del mapamundi', () => {
  it('tiene un contorno distinto y una etiqueta visible por territorio', () => {
    expect(Object.keys(TERRITORIOS).sort()).toEqual([...TERRITORIO_IDS].sort());
    expect(new Set(TERRITORIO_IDS.map((id) => TERRITORIOS[id].contorno)).size).toBe(24);
    for (const id of TERRITORIO_IDS) {
      expect(TERRITORIOS[id].contorno).toMatch(/^M[-\d.\sLMZ]+Z$/);
      expect(visible(etiquetaDe(id, false)) && visible(etiquetaDe(id, true))).toBe(true);
    }
  });

  it('las rutas marítimas son conexiones y las fronteras cerradas no lo son', () => {
    for (const { entre, puntos } of RUTAS_MARITIMAS) {
      expect(sonVecinos(...entre)).toBe(true);
      expect(puntos).toHaveLength(2);
    }
    for (const { entre, puntos } of FRONTERAS_CERRADAS) {
      expect(sonVecinos(...entre)).toBe(false);
      expect(puntos.length).toBeGreaterThan(0);
    }
  });

  it('nombra todos los territorios a la vista del mundo, también en una ventana pequeña', () => {
    for (const escala of [1, 0.89, 0.8, 0.71])
      expect([escala, nombresQueCaben(TERRITORIO_IDS, escala).size]).toEqual([escala, 24]);
    // De más lejos no caben: se nombran antes los primeros.
    const lejos = nombresQueCaben([...TERRITORIO_IDS].reverse(), 0.55);
    expect(lejos.size).toBeLessThan(24);
    expect(lejos.has(TERRITORIO_IDS.at(-1)!)).toBe(true);
  });

  it('rotula los continentes en el mar, sin pisar ningún territorio', () => {
    const nombres = nombresQueCaben(TERRITORIO_IDS, 1);
    const sitios = colocarContinentes('medio', 1, nombres);
    expect([...sitios.keys()]).toEqual([...CONTINENTE_IDS]);
    const letras = [...sitios].map(([id, [x, y]]) => {
      const mitad = CONTINENTES[id].nombre.length * 5;
      return { x1: x - mitad, x2: x + mitad, y1: y - 7, y2: y + 7 };
    });
    for (const id of TERRITORIO_IDS) {
      const { pastilla, nombre } = cajasDe(id, 'medio', etiquetaDe(id, false), 1, nombres.get(id));
      for (const caja of letras)
        expect([id, chocan(caja, pastilla) || chocan(caja, nombre!)]).toEqual([id, false]);
    }
  });

  it('con el mundo entero en un móvil, cada pastilla recibe los toques que caen en ella', () => {
    const escala = 390 / (MUNDO.x2 - MUNDO.x1);
    const centro = (id: (typeof TERRITORIO_IDS)[number]): [number, number] => {
      const [x, y] = etiquetaDe(id, false);
      return [x * escala, y * escala];
    };
    for (const id of TERRITORIO_IDS) {
      const [x, y] = centro(id);
      expect(masJunto([x, y], centro)).toBe(id);
      expect(masJunto([x + 3, y - 3], centro)).toBe(id);
    }
    expect(masJunto([-40, -40], centro)).toBeNull();
  });

  it('rotula los países de todo el mundo, más cuanto más cerca y sin que se pisen', async () => {
    const { nombres } = await cargarPaises();
    const unicos = new Set(nombres.map(([nombre]) => nombre));
    expect(unicos.size).toBe(nombres.length);
    for (const pais of ['España', 'Japón', 'Kenia', 'Perú', 'Nueva Zelanda', 'Vietnam', 'Canadá'])
      expect(unicos).toContain(pais);
    const lejos = colocarPaises(nombres, 2);
    const cerca = colocarPaises(nombres, 5);
    expect(lejos.length).toBeGreaterThan(30);
    expect(cerca.length).toBeGreaterThan(lejos.length);
    for (const a of cerca)
      for (const b of cerca)
        if (a !== b && Math.abs(a.punto[1] - b.punto[1]) * 5 < 15)
          expect(Math.abs(a.punto[0] - b.punto[0]) * 5).toBeGreaterThan(15);
  });
});

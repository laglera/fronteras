import { describe, expect, it } from 'vitest';
import { LIENZO } from '../src/mapa/datos';
import {
  columnaReal,
  cuadricula,
  ladoTesela,
  limitarCentro,
  TESELA,
  type Hueco,
} from '../src/mapa/giro';

const EUROPA = [733, 306.5] as const;
const HUECOS: Record<string, Hueco> = {
  portátil: { ancho: 940, alto: 900 },
  'pantalla grande': { ancho: 2060, alto: 1440 },
  'pantalla muy ancha': { ancho: 2940, alto: 1440 },
  'tableta de pie': { ancho: 604, alto: 1366 },
  móvil: { ancho: 390, alto: 176 },
};

/** Lo que se ve, en unidades del lienzo. */
function visto([x, y]: readonly [number, number], h: Hueco) {
  const u = TESELA.lado / ladoTesela(h) / 2;
  return {
    x1: x - h.ancho * u,
    x2: x + h.ancho * u,
    y1: y - h.alto * u,
    y2: y + h.alto * u,
  };
}

describe('el mundo que gira en el inicio', () => {
  it('las teselas dan la vuelta justa al mundo', () => {
    expect(TESELA.columnas * TESELA.lado).toBe(LIENZO.ancho);
    expect([-9, -1, 0, 7, 8, 17].map(columnaReal)).toEqual([7, 7, 0, 7, 0, 1]);
  });

  it.each(Object.entries(HUECOS))('lo que se ve está siempre cubierto: %s', (_, hueco) => {
    for (let x = -2000; x <= 3000; x += 37)
      for (const y of [-500, 100, 306.5, 600, 2000]) {
        const centro = limitarCentro([x, y], hueco);
        const v = visto(centro, hueco);
        const c = cuadricula(centro, hueco);
        expect(c.c1 * TESELA.lado).toBeLessThanOrEqual(v.x1);
        expect((c.c2 + 1) * TESELA.lado).toBeGreaterThanOrEqual(v.x2);
        expect(TESELA.arriba + c.f1 * TESELA.lado).toBeLessThanOrEqual(v.y1 + 1e-6);
        expect(TESELA.arriba + (c.f2 + 1) * TESELA.lado).toBeGreaterThanOrEqual(v.y2 - 1e-6);
      }
  });

  it.each(Object.entries(HUECOS))('empieza en Europa sin cargar el resto: %s', (_, hueco) => {
    expect(limitarCentro([...EUROPA], hueco)).toEqual(EUROPA);
    const c = cuadricula([...EUROPA], hueco);
    expect((c.c2 - c.c1 + 1) * (c.f2 - c.f1 + 1)).toBeLessThanOrEqual(12);
  });

  it('las teselas miden un número entero de píxeles, para que no se vean las uniones', () => {
    for (const hueco of Object.values(HUECOS)) expect(ladoTesela(hueco) % 1).toBe(0);
  });
});

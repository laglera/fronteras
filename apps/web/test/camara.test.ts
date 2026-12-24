import { TERRITORIO_IDS, VECINOS } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { acercar, asegurar, contorno, encuadrar, limitar, seVeElMundo, verMundo, type Zona } from '../src/mapa/camara';
import { MUNDO, TERRITORIOS, type Punto } from '../src/mapa/datos';
import { masCercano } from '../src/mapa/Mapamundi';

const ESCRITORIO: Zona = { ancho: 1440, alto: 900, arriba: 60, abajo: 146 };
const MOVIL: Zona = { ancho: 390, alto: 844, arriba: 96, abajo: 200 };

describe('cámara', () => {
  it('a 1440 × 900, el lienzo coincide con la pantalla', () => {
    const c = verMundo(ESCRITORIO);
    expect(c.s).toBeCloseTo(1);
    expect(c.x).toBeCloseTo(0);
    expect(c.y).toBeCloseTo(0);
  });

  it('en un móvil cabe todo el mundo', () => {
    const c = verMundo(MOVIL);
    expect(MUNDO.x1 * c.s + c.x).toBeGreaterThanOrEqual(-0.01);
    expect(MUNDO.x2 * c.s + c.x).toBeLessThanOrEqual(390.01);
  });

  it('el mundo se sigue viendo entero aunque una barra cambie de alto', () => {
    const c = verMundo(MOVIL);
    expect(seVeElMundo(c, { ...MOVIL, abajo: MOVIL.abajo - 30 })).toBe(true);
    expect(seVeElMundo(acercar(c, 1.5, 100, 400, MOVIL), MOVIL)).toBe(false);
  });

  it('acercar deja quieto el punto señalado y no se sale del mundo', () => {
    const c = acercar(verMundo(ESCRITORIO), 3, 700, 400, ESCRITORIO);
    expect((700 - c.x) / c.s).toBeCloseTo(700);
    expect((400 - c.y) / c.s).toBeCloseTo(400);
    const lejos = limitar({ s: 3, x: 99_999, y: -99_999 }, ESCRITORIO);
    expect(lejos.x).toBeCloseTo(0);
    expect(MUNDO.y2 * 3 + lejos.y).toBeCloseTo(754);
    expect(acercar(c, 0.001, 0, 0, ESCRITORIO)).toEqual(verMundo(ESCRITORIO));
  });

  it('asegurar mueve el mapa solo si hace falta', () => {
    const c = encuadrar({ x1: 150, x2: 400, y1: 150, y2: 350 }, MOVIL, 20);
    const visible = TERRITORIOS['ee-uu-oeste'].etiqueta;
    expect(asegurar(c, [visible], MOVIL, 40)).toBe(c);
    const australia = TERRITORIOS.australia.etiqueta;
    const d = asegurar(c, [australia], MOVIL, 40);
    expect(australia[0] * d.s + d.x).toBeLessThanOrEqual(350.5);
  });
});

describe('lo que flota sobre el mapa de un móvil', () => {
  // Con una propuesta y el resumen arriba, y el aviso de la primera partida y los botones abajo.
  const ZONA: Zona = {
    ancho: 390,
    alto: 844,
    arriba: 103,
    abajo: 233,
    aire: { arriba: 132, abajo: 168 },
  };
  const MARGEN = { x: 56, arriba: 48 + 76, abajo: 46 + 168 };

  it('no tapa ningún territorio encuadrado, tampoco los del borde del mundo', () => {
    for (const id of TERRITORIO_IDS)
      for (const ids of [[id], [id, VECINOS[id][0]!], [id, ...VECINOS[id]]]) {
        const puntos = ids.map((t) => TERRITORIOS[t].etiqueta);
        const inicial = verMundo(ZONA);
        for (const c of [
          encuadrar(contorno(puntos), ZONA, MARGEN, 1.6),
          asegurar({ ...inicial, s: 1.6 }, puntos, ZONA, MARGEN),
        ])
          for (const [, y] of puntos) {
            const enPantalla = y * c.s + c.y;
            expect([ids, enPantalla >= 103 + 76 + 20]).toEqual([ids, true]);
            expect([ids, enPantalla <= 844 - 233 - 168 - 16]).toEqual([ids, true]);
          }
      }
  });
});

describe('recorrido con las flechas', () => {
  it('va al vecino visual en cada dirección y llega a todos los territorios', () => {
    expect(masCercano('ee-uu-oeste', [1, 0])).toBe('ee-uu-este');
    expect(masCercano('ee-uu-oeste', [0, 1])).toBe('mexico-y-centroamerica');
    expect(masCercano('alaska-y-canada-oeste', [-1, 0])).toBeNull();
    const vistos = new Set([TERRITORIO_IDS[0]!]);
    const flechas: Punto[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const id of vistos)
      for (const flecha of flechas) {
        const siguiente = masCercano(id, flecha);
        if (siguiente) vistos.add(siguiente);
      }
    expect(vistos.size).toBe(32);
  });
});

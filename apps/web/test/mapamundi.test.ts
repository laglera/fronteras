import { CONTINENTES, CONTINENTE_IDS, RUTAS_MARITIMAS, TERRITORIO_IDS } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { cruce, ORILLAS_DE_CRUCE, sinCruzar, sitioDeOrilla } from '../src/mapa/cruces';
import {
  cargarPaises,
  etiquetaDe,
  LINDES,
  MUNDO,
  RUTAS,
  TERRITORIOS,
} from '../src/mapa/datos';
import { dudosos, masJunto } from '../src/mapa/Mapamundi';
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
    expect(new Set(TERRITORIO_IDS.map((id) => TERRITORIOS[id].contorno)).size).toBe(32);
    for (const id of TERRITORIO_IDS) {
      expect(TERRITORIOS[id].contorno).toMatch(/^M[-\d.\sLMZ]+Z$/);
      for (const nivel of ['lejos', 'medio', 'cerca'] as const)
        expect(visible(etiquetaDe(id, nivel))).toBe(true);
    }
  });

  it('dibuja todas las rutas marítimas del juego y ninguna más', () => {
    const pares = (lista: readonly (readonly string[])[]) =>
      lista.map((par) => [...par].sort().join(' ')).sort();
    const cruces = ORILLAS_DE_CRUCE.map(({ territorio, adonde }) => [territorio, adonde]);
    expect(pares([...RUTAS.map(({ entre }) => entre), ...cruces])).toEqual(
      // Las que dan la vuelta al mundo se dibujan en sus dos orillas.
      pares([...RUTAS_MARITIMAS, ...RUTAS_MARITIMAS.filter(([a, b]) => cruce(a, b))]),
    );
    for (const { puntos } of RUTAS) expect(puntos).toHaveLength(2);
  });

  it('las rutas que dan la vuelta salen por un borde y entran por el otro a la misma altura', () => {
    expect(ORILLAS_DE_CRUCE).toHaveLength(4);
    for (const { territorio, adonde } of ORILLAS_DE_CRUCE) {
      const { salida, entrada } = cruce(territorio, adonde)!;
      expect([salida[0], entrada[0]].sort((a, b) => a - b)).toEqual([MUNDO.x1, MUNDO.x2]);
      expect(salida[1]).toBe(entrada[1]);
    }
    expect(cruce('china', 'india')).toBeNull();
    expect(sinCruzar(['lejano-oriente', 'canada-este'], ['alaska-y-canada-oeste'])).toEqual(['canada-este']);
  });

  it('sus etiquetas no tapan ninguna pastilla', () => {
    for (const [nivel, escala, letra, alto] of [
      ['medio', 1, 8, 44],
      ['lejos', 0.27, 6, 28],
    ] as const)
      for (const orilla of ORILLAS_DE_CRUCE) {
        const [x, y] = sitioDeOrilla(orilla, nivel).map((n) => n * escala) as [number, number];
        const ancho = orilla.texto.length * letra + 20;
        const x1 = orilla.lado === 'izquierda' ? x : x - ancho;
        const caja = { x1, x2: x1 + ancho, y1: y, y2: y + alto };
        const tapadas = TERRITORIO_IDS.filter((id) => {
          const [u, v] = etiquetaDe(id, nivel);
          return chocan(caja, cajasDe(id, nivel, [u * escala, v * escala]).pastilla);
        });
        expect([orilla.texto, nivel, tapadas]).toEqual([orilla.texto, nivel, []]);
      }
  });

  it('dibuja las fronteras entre territorios y, aparte, las de los continentes', () => {
    for (const lineas of [LINDES.territorios, LINDES.continentes])
      expect(lineas).toMatch(/^M[-\d.\sLMZ]+$/);
  });

  it('nombra todos los territorios a la vista del mundo, también en una ventana pequeña', () => {
    for (const escala of [1, 0.89, 0.8, 0.71])
      expect([escala, nombresQueCaben(TERRITORIO_IDS, escala).size]).toEqual([escala, 32]);
    // De más lejos no caben: se nombran antes los primeros.
    const lejos = nombresQueCaben([...TERRITORIO_IDS].reverse(), 0.55);
    expect(lejos.size).toBeLessThan(32);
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
      const { pastilla, nombre } = cajasDe(id, 'medio', etiquetaDe(id, 'medio'), 1, nombres.get(id));
      for (const caja of letras)
        expect([id, chocan(caja, pastilla) || chocan(caja, nombre!)]).toEqual([id, false]);
    }
  });

  it('de lejos, ninguna pastilla tapa a otra', () => {
    const escala = 0.36;
    const cajas = TERRITORIO_IDS.map((id) => {
      const [x, y] = etiquetaDe(id, 'lejos');
      return [id, cajasDe(id, 'lejos', [x * escala, y * escala]).pastilla] as const;
    });
    for (const [a, caja] of cajas)
      expect([a, cajas.filter(([b, otra]) => a !== b && chocan(caja, otra))]).toEqual([a, []]);
  });

  it('un toque entre dos pastillas muy juntas no elige ninguna', () => {
    const centros: Partial<Record<string, [number, number]>> = { china: [100, 100], india: [130, 100] };
    const centro = (id: (typeof TERRITORIO_IDS)[number]): [number, number] => centros[id] ?? [900, 900];
    expect(dudosos([115, 100], centro)).toEqual(['india', 'china']);
    expect(dudosos([101, 100], centro)).toEqual([]);
    expect(dudosos([400, 400], centro)).toEqual([]);
  });

  it('con el mundo entero en un móvil, cada pastilla recibe los toques que caen en ella', () => {
    const escala = 390 / (MUNDO.x2 - MUNDO.x1);
    const centro = (id: (typeof TERRITORIO_IDS)[number]): [number, number] => {
      const [x, y] = etiquetaDe(id, 'lejos');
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

import { TERRITORIO_IDS, VECINOS } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { contorno, encuadrar, verMundo, type Camara, type Zona } from '../src/mapa/camara';
import { etiquetaDe, TERRITORIOS, type Punto } from '../src/mapa/datos';
import { ALTO_ETIQUETA, anchoEtiqueta, cajaDe, colocarAviso, colocarEtiquetas } from '../src/mapa/etiquetas';
import { cajasDe, chocan, type Caja, type Nivel } from '../src/mapa/rotulos';

const PANTALLAS: Record<string, Zona> = {
  escritorio: { ancho: 1440, alto: 900, arriba: 60, abajo: 148 },
  movil: { ancho: 390, alto: 844, arriba: 103, abajo: 233 },
};

/** La pastilla sin su borde: rozarlo no tapa el número. */
const numero = (p: Caja): Caja => ({ x1: p.x1 + 3, x2: p.x2 - 3, y1: p.y1 + 3, y2: p.y2 - 3 });

describe('etiquetas de los objetivos', () => {
  it.each(Object.entries(PANTALLAS))(
    'no se pisan, no tapan tropas ni se salen, con todos los vecinos a la vez: %s',
    (nombre, zona) => {
      for (const origen of TERRITORIO_IDS) {
        const vecinos = VECINOS[origen];
        const puntos = [origen, ...vecinos].map((id) => TERRITORIOS[id].etiqueta);
        const camara: Camara =
          nombre === 'movil' ? encuadrar(contorno(puntos), zona, 56, 1.6) : verMundo(zona);
        const nivel: Nivel = camara.s < 0.6 ? 'lejos' : 'medio';
        const pastillas = new Map(
          TERRITORIO_IDS.map((id) => {
            const [x, y] = etiquetaDe(id, false);
            const centro: Punto = [x * camara.s + camara.x, y * camara.s + camara.y];
            return [id, cajasDe(id, nivel, centro).pastilla];
          }),
        );
        const marco = {
          x1: 0,
          x2: zona.ancho,
          y1: zona.arriba,
          y2: zona.alto - zona.abajo,
        };
        const peticiones = vecinos.map((id) => ({
          id,
          ancho: anchoEtiqueta('Te faltan 12 tropas'),
          alto: ALTO_ETIQUETA,
        }));
        const puestas = colocarEtiquetas(peticiones, {
          pastillas,
          nombres: new Map(),
          botones: [],
          marco,
        });
        const cajas = peticiones.map((p) => cajaDe(p, puestas.get(p.id)!));
        cajas.forEach((caja, i) => {
          expect([origen, caja.x1 >= 0, caja.x2 <= zona.ancho]).toEqual([origen, true, true]);
          for (const [id, p] of pastillas)
            expect([origen, id, chocan(caja, numero(p))]).toEqual([origen, id, false]);
          for (const otra of cajas.slice(i + 1))
            expect([origen, chocan(caja, otra)]).toEqual([origen, false]);
        });
      }
    },
  );
});

describe('aviso de la primera partida', () => {
  it.each(Object.entries(PANTALLAS))(
    'no tapa los territorios que hay que tocar y cabe entero: %s',
    (nombre, zona) => {
      const tamano = { ancho: 284, alto: 132 };
      const marco = { x1: 0, x2: zona.ancho, y1: zona.arriba, y2: zona.alto - zona.abajo };
      const botones = [
        { x1: 0, x2: 204, y1: zona.arriba, y2: zona.arriba + 60 },
        { x1: 0, x2: 240, y1: marco.y2 - 56, y2: marco.y2 - 12 },
      ];
      for (const origen of TERRITORIO_IDS) {
        const activos = [origen, ...VECINOS[origen].slice(0, nombre === 'movil' ? 1 : 2)];
        const puntos = activos.map((id) => TERRITORIOS[id].etiqueta);
        const camara = encuadrar(contorno(puntos), zona, 56, 1.6);
        const pastillas = new Map(
          TERRITORIO_IDS.map((id) => {
            const [x, y] = etiquetaDe(id, false);
            const centro: Punto = [x * camara.s + camara.x, y * camara.s + camara.y];
            return [id, cajasDe(id, 'medio', centro).pastilla];
          }),
        );
        const escena = { pastillas, nombres: new Map(), botones, marco };
        const sitio = colocarAviso(tamano, activos, escena);
        expect([origen, sitio && activos.includes(sitio.id)]).toEqual([origen, true]);
        const caja = cajaDe(tamano, sitio!.centro);
        const tapados = activos.filter((id) => chocan(caja, numero(pastillas.get(id)!)));
        expect([origen, tapados]).toEqual([origen, []]);
        // En un móvil a veces no hay otro sitio: entonces queda debajo de un botón, que sigue a mano.
        const pisados = nombre === 'movil' ? [] : botones.filter((boton) => chocan(caja, boton));
        expect([origen, pisados]).toEqual([origen, []]);
        expect([origen, caja.x1 >= 0, caja.x2 <= zona.ancho]).toEqual([origen, true, true]);
        expect([origen, caja.y1 >= marco.y1, caja.y2 <= marco.y2]).toEqual([origen, true, true]);
      }
    },
  );
});

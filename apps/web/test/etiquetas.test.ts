import { TERRITORIO_IDS, VECINOS, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { contorno, encuadrar, verMundo, type Camara, type Zona } from '../src/mapa/camara';
import { etiquetaDe, TERRITORIOS, type Punto } from '../src/mapa/datos';
import { cajaDe, colocarAviso, colocarJunto, colocarRueda } from '../src/mapa/etiquetas';
import { cajasDe, chocan, type Caja, type Nivel } from '../src/mapa/rotulos';

const PANTALLAS: Record<string, Zona> = {
  escritorio: { ancho: 1440, alto: 900, arriba: 60, abajo: 148 },
  movil: { ancho: 390, alto: 844, arriba: 103, abajo: 233 },
};

/** La pastilla sin su borde: rozarlo no tapa el número. */
const numero = (p: Caja): Caja => ({ x1: p.x1 + 3, x2: p.x2 - 3, y1: p.y1 + 3, y2: p.y2 - 3 });

describe('resultado de una conquista', () => {
  it.each(Object.entries(PANTALLAS))(
    'no se sale ni tapa las tropas: %s',
    (nombre, zona) => {
      for (const id of TERRITORIO_IDS) {
        const puntos = [id, ...VECINOS[id]].map((v) => TERRITORIOS[v].etiqueta);
        const camara: Camara =
          nombre === 'movil' ? encuadrar(contorno(puntos), zona, 56, 1.6) : verMundo(zona);
        const nivel: Nivel = camara.s < 0.6 ? 'lejos' : 'medio';
        const pastillas = new Map(
          TERRITORIO_IDS.map((otro) => {
            const [x, y] = etiquetaDe(otro, false);
            const centro: Punto = [x * camara.s + camara.x, y * camara.s + camara.y];
            return [otro, cajasDe(otro, nivel, centro).pastilla];
          }),
        );
        const marco = { x1: 0, x2: zona.ancho, y1: zona.arriba, y2: zona.alto - zona.abajo };
        const tamano = { ancho: 250, alto: 66 };
        const escena = { pastillas, nombres: new Map(), botones: [], marco };
        const caja = cajaDe(tamano, colocarJunto(id, tamano, escena));
        expect([id, caja.x1 >= 0, caja.x2 <= zona.ancho]).toEqual([id, true, true]);
        const tapados = [...pastillas].filter(([, p]) => chocan(caja, numero(p)));
        // En un móvil no siempre queda hueco; se quita al tocar cualquier cosa.
        expect([id, tapados.length <= (nombre === 'movil' ? 1 : 0)]).toEqual([id, true]);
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

describe('la rueda de un territorio', () => {
  const OPCION = { ancho: 104, alto: 66 };
  const CASOS = {
    propio: { centro: null, opciones: [OPCION, OPCION, OPCION], nota: null },
    'propio, con explicación': {
      centro: null,
      opciones: [OPCION, OPCION, OPCION],
      nota: { ancho: 236, alto: 58 },
    },
    ajeno: { centro: { ancho: 232, alto: 128 }, opciones: [OPCION, OPCION], nota: null },
  };
  const apaisado: Zona = { ancho: 844, alto: 390, arriba: 53, abajo: 122 };
  it.each(
    Object.entries({ ...PANTALLAS, apaisado }).flatMap(([pantalla, zona]) =>
      Object.entries(CASOS).map(([caso, piezas]) => [pantalla, caso, zona, piezas] as const),
    ),
  )('cabe entera y sin pisarse: %s, %s', (pantalla, _, zona, piezas) => {
    for (const id of TERRITORIO_IDS) {
      const vecino = VECINOS[id][0]!;
      const puntos = [id, vecino].map((v) => TERRITORIOS[v].etiqueta);
      const camara =
        pantalla === 'escritorio' ? verMundo(zona) : encuadrar(contorno(puntos), zona, 56, 1.6);
      const nivel: Nivel = camara.s < 0.6 ? 'lejos' : 'medio';
      const en = (otro: TerritorioId): Punto => {
        const [x, y] = etiquetaDe(otro, false);
        return [x * camara.s + camara.x, y * camara.s + camara.y];
      };
      const pastillas = new Map(TERRITORIO_IDS.map((o) => [o, cajasDe(o, nivel, en(o)).pastilla]));
      const marco = { x1: 0, x2: zona.ancho, y1: zona.arriba, y2: zona.alto - zona.abajo };
      const escena = { pastillas, nombres: new Map(), botones: [], marco };
      const sitio = colocarRueda(id, piezas, escena, new Set([vecino]));
      const [cx, cy] = en(id);
      const cajas = [
        piezas.centro && cajaDe(piezas.centro, [cx + sitio.centro[0], cy + sitio.centro[1]]),
        ...piezas.opciones.map((o, i) =>
          cajaDe(o, [cx + sitio.opciones[i]![0], cy + sitio.opciones[i]![1]]),
        ),
        piezas.nota && cajaDe(piezas.nota, [cx + sitio.nota![0], cy + sitio.nota![1]]),
      ].filter((caja) => caja !== null);
      for (const [i, caja] of cajas.entries()) {
        const dentro =
          caja.x1 >= -1 && caja.x2 <= zona.ancho + 1 && caja.y1 >= marco.y1 - 1 && caja.y2 <= marco.y2 + 1;
        expect([id, i, dentro]).toEqual([id, i, true]);
        expect([id, i, cajas.some((otra, j) => j < i && chocan(caja, otra))]).toEqual([id, i, false]);
        // Se sigue viendo el otro territorio de la orden. En un móvil no siempre queda hueco.
        if (pantalla === 'escritorio')
          expect([id, i, chocan(caja, numero(pastillas.get(vecino)!))]).toEqual([id, i, false]);
      }
    }
  });
});

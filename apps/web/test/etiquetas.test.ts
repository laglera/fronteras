import { TERRITORIO_IDS, VECINOS } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { contorno, encuadrar, verMundo, type Camara, type Zona } from '../src/mapa/camara';
import { etiquetaDe, TERRITORIOS, type Punto } from '../src/mapa/datos';
import { cajaDe, colocarAviso, colocarJunto, colocarRueda } from '../src/mapa/etiquetas';
import { cajasDe, chocan, type Caja, type Nivel } from '../src/mapa/rotulos';
import { ARCOS, medidasDe, type Lugar } from '../src/partida/aro';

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
  const apaisado: Zona = { ancho: 844, alto: 390, arriba: 53, abajo: 122 };
  const pequeno: Zona = { ancho: 360, alto: 640, arriba: 103, abajo: 210 };
  it.each(
    Object.entries({ ...PANTALLAS, apaisado, pequeno }).flatMap(([pantalla, zona]) =>
      [false, true].flatMap((capsula) =>
        [false, true].map((nota) => [pantalla, capsula, nota, zona] as const),
      ),
    ),
  )('cabe entera, con lo que lleva al lado sin pisarse: %s (%s, %s)', (pantalla, capsula, nota, zona) => {
    const baja = pantalla === 'apaisado';
    const { radio } = medidasDe(baja);
    const juntos = [
      ...(capsula ? [{ ...(baja ? { ancho: 188, alto: 88 } : { ancho: 344, alto: 44 }), fijo: true }] : []),
      ...(nota ? [baja ? { ancho: 188, alto: 118 } : { ancho: 236, alto: 98 }] : []),
    ];
    const marco = { x1: 6, x2: zona.ancho - 6, y1: zona.arriba + 6, y2: zona.alto - zona.abajo - 6 };
    // También con el territorio en el mismo borde, o fuera porque se ha arrastrado el mapa.
    const camara = verMundo(zona);
    const puntos = [
      ...TERRITORIO_IDS.map((id): Punto => {
        const [x, y] = etiquetaDe(id, false);
        return [x * camara.s + camara.x, y * camara.s + camara.y];
      }),
      [0, 0] as Punto,
      [zona.ancho + 50, zona.alto] as Punto,
    ];
    for (const punto of puntos) {
      const sitio = colocarRueda(punto, { radio, juntos }, { botones: [], marco });
      const { x1, x2, y1, y2 } = sitio.limites;
      const centro: Punto = [
        Math.min(Math.max(punto[0], x1), x2),
        Math.min(Math.max(punto[1], y1), y2),
      ];
      const aro = cajaDe({ ancho: 2 * radio, alto: 2 * radio }, centro);
      const cajas = [
        aro,
        ...juntos.map((t, i) =>
          cajaDe(t, [centro[0] + sitio.juntos[i]![0], centro[1] + sitio.juntos[i]![1]]),
        ),
      ];
      for (const [i, caja] of cajas.entries()) {
        const dentro =
          caja.x1 >= marco.x1 - 1 &&
          caja.x2 <= marco.x2 + 1 &&
          // Una explicación puede tapar un momento la barra de arriba.
          caja.y1 >= (i > Number(capsula) ? 0 : marco.y1 - 1) &&
          caja.y2 <= marco.y2 + 1;
        expect([punto, i, dentro]).toEqual([punto, i, true]);
        expect([punto, i, cajas.some((otra, j) => j < i && chocan(caja, otra))]).toEqual([punto, i, false]);
      }
      // La punta señala el territorio solo si la rueda se ha apartado de él.
      const lejos = Math.hypot(punto[0] - centro[0], punto[1] - centro[1]);
      expect(sitio.punta === null).toBe(lejos <= 6);
    }
  });

  it('si no cabe entre las barras, tapa la de arriba y no la de las órdenes', () => {
    const marco = { x1: 6, x2: 661, y1: 59, y2: 200 };
    const { limites, encima } = colocarRueda([300, 100], { radio: 98, juntos: [] }, { botones: [], marco });
    expect(encima).toBe(true);
    expect(limites.y1).toBe(limites.y2);
    expect([limites.y2 - 98 >= 0, limites.y2 + 98 <= 210]).toEqual([true, true]);
  });
});

describe('los sectores de la rueda', () => {
  const JUEGOS: Lugar[][] = [
    ['arriba', 'derecha', 'izquierda'],
    ['mitadDeArriba', 'mitadDeAbajo'],
    ['cuartoIzquierdo', 'cuartoDerecho', 'mitadDeAbajo'],
    ['entero'],
  ];
  it('completan siempre el mismo círculo, sin huecos', () => {
    for (const juego of JUEGOS) {
      const total = juego.reduce((n, lugar) => n + ARCOS[lugar].hasta - ARCOS[lugar].desde, 0);
      expect([juego, total]).toEqual([juego, 360]);
    }
  });
  it.each([false, true])('miden al menos 44 px en su parte más estrecha (en horizontal: %s)', (baja) => {
    const { radio, hueco } = medidasDe(baja);
    expect(radio - hueco).toBeGreaterThanOrEqual(44);
    for (const { desde, hasta } of Object.values(ARCOS)) {
      // La cuerda junto al centro; de media vuelta en adelante ya no estrecha.
      const cuerda = 2 * hueco * Math.sin((Math.min(180, hasta - desde) * Math.PI) / 360);
      expect(cuerda).toBeGreaterThanOrEqual(44);
    }
  });
});

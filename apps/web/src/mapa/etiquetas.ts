import type { TerritorioId } from '@fronteras/shared';
import type { Punto } from './datos';
import { chocan, type Caja } from './rotulos';

/** En píxeles. */
export interface Tamano {
  ancho: number;
  alto: number;
}

/** Todo lo que se ve en la pantalla y no conviene tapar. */
export interface Escena {
  pastillas: ReadonlyMap<TerritorioId, Caja>;
  /** Nombres de los territorios. Si no cabe todo, se tapan y se callan. */
  nombres: ReadonlyMap<TerritorioId, Caja>;
  /** Botones que flotan sobre el mapa. */
  botones: readonly Caja[];
  /** Hueco que dejan las barras. */
  marco: Caja;
}

const AIRE = 5;
/** Distancias añadidas si no cabe pegada: entonces la une una línea a su pastilla. */
const LEJOS = [22, 46, 78] as const;

const solape = (a: Caja, b: Caja) =>
  chocan(a, b)
    ? (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * (Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
    : 0;

/** Lo que cuesta tapar algo: rozarlo ya es malo, y cuanto más, peor. */
const tapar = (partes: readonly number[]) =>
  partes.reduce((suma, parte) => suma + (parte > 0 ? 10 + 60 * parte : 0), 0);

/** Lo que cuesta quedar tan cerca de algo ajeno que parezca suyo. */
const confundir = (solapes: readonly number[]) => 1.5 * solapes.filter((s) => s > 0).length;

/** Extremo de la línea que une una pastilla con su etiqueta, sin llegar a las esquinas. */
export function enganche([x, y]: Punto, caja: Caja): Punto {
  return [
    Math.min(Math.max(x, caja.x1 + 10), caja.x2 - 10),
    Math.min(Math.max(y, caja.y1 + 6), caja.y2 - 6),
  ];
}

/** Cuántas de las cajas atraviesa esa línea. */
function estorbos(pastilla: Caja, etiqueta: Caja, cajas: readonly Caja[]): number {
  const x = (pastilla.x1 + pastilla.x2) / 2;
  const y = (pastilla.y1 + pastilla.y2) / 2;
  const [u, v] = enganche([x, y], etiqueta);
  const pasos = [0.2, 0.35, 0.5, 0.65, 0.8].map((t) => [x + (u - x) * t, y + (v - y) * t] as const);
  return cajas.filter((c) =>
    pasos.some(([a, b]) => a > c.x1 && a < c.x2 && b > c.y1 && b < c.y2),
  ).length;
}

export const cajaDe = ({ ancho, alto }: Tamano, [x, y]: Punto): Caja => ({
  x1: x - ancho / 2,
  x2: x + ancho / 2,
  y1: y - alto / 2,
  y2: y + alto / 2,
});

/** Centros posibles de una etiqueta junto a su pastilla, de más a menos natural. */
function sitios(
  { ancho, alto }: Tamano,
  pastilla: Caja,
  nombre: Caja | undefined,
  marco: Caja,
): Punto[] {
  const cx = (pastilla.x1 + pastilla.x2) / 2;
  const cy = (pastilla.y1 + pastilla.y2) / 2;
  const arriba = pastilla.y1 - AIRE - alto / 2;
  const abajo = pastilla.y2 + AIRE + alto / 2;
  const bajoNombre = nombre ? Math.max(abajo, nombre.y2 + 2 + alto / 2) : abajo;
  const derecha = pastilla.x2 + AIRE + ancho / 2;
  const izquierda = pastilla.x1 - AIRE - ancho / 2;
  // Sin salirse por los lados si basta con correrla.
  const dentro = (x: number) => Math.min(Math.max(x, marco.x1 + ancho / 2), marco.x2 - ancho / 2);
  const corridas = [0, 0.18, -0.18, 0.36, -0.36, 0.52, -0.52].map((parte) =>
    Math.abs(dentro(cx) - cx) < ancho * 0.55 ? dentro(cx + parte * ancho) : cx + parte * ancho,
  );
  return [
    ...[arriba, bajoNombre, abajo].flatMap((y) => corridas.map((x): Punto => [x, y])),
    ...[cy, cy - alto * 0.6, cy + alto * 0.6].flatMap((y): Punto[] => [
      [derecha, y],
      [izquierda, y],
    ]),
    // Con todo ocupado alrededor, algo más lejos.
    ...LEJOS.flatMap((d) => [
      ...[arriba - d, bajoNombre + d].flatMap((y) => corridas.map((x): Punto => [x, y])),
      ...[cy - alto, cy, cy + alto].flatMap((y): Punto[] => [
        [derecha + d, y],
        [izquierda - d, y],
      ]),
    ]),
  ];
}

/** Centro para un cuadro junto a la pastilla de un territorio, sin tapar las tropas de nadie. */
export function colocarJunto(id: TerritorioId, tamano: Tamano, escena: Escena): Punto {
  const { marco, botones } = escena;
  const area = tamano.ancho * tamano.alto;
  const pastilla = escena.pastillas.get(id)!;
  const ajenas = [...escena.pastillas].filter(([otro]) => otro !== id).map(([, c]) => c);
  const coste = (centro: Punto, orden: number) => {
    const caja = cajaDe(tamano, centro);
    const partes = (cajas: Iterable<Caja>) => [...cajas].map((otra) => solape(caja, otra) / area);
    return (
      tapar(partes(escena.pastillas.values())) +
      5 * estorbos(pastilla, caja, ajenas) +
      80 * (1 - solape(caja, marco) / area) +
      30 * suma(partes(botones)) +
      4 * suma(partes(escena.nombres.values())) +
      orden * 0.02
    );
  };
  const candidatos = sitios(tamano, pastilla, escena.nombres.get(id), marco);
  const costes = candidatos.map(coste);
  return candidatos[costes.indexOf(Math.min(...costes))]!;
}

/** Cada cuántos píxeles se prueba un sitio para el aviso. */
const REJILLA = 16;
/** Hueco que conviene dejar entre el aviso y la pastilla que señala. */
const AIRE_AVISO = 16;

const suma = (partes: readonly number[]) => partes.reduce((total, parte) => total + parte, 0);

/** Píxeles que separan dos cajas; 0 si se tocan. */
const separacion = (a: Caja, b: Caja) =>
  Math.hypot(
    Math.max(0, a.x1 - b.x2, b.x1 - a.x2),
    Math.max(0, a.y1 - b.y2, b.y1 - a.y2),
  );

/**
 * Sitio para un aviso junto a alguno de los territorios `activos`, sin tapar ninguno de los que
 * hay que ver. Devuelve también a cuál señala.
 */
export function colocarAviso(
  tamano: Tamano,
  activos: readonly TerritorioId[],
  { pastillas, nombres, botones, marco }: Escena,
  evitar: readonly TerritorioId[] = activos,
): { id: TerritorioId; centro: Punto } | null {
  const area = tamano.ancho * tamano.alto;
  const seVe = (id: TerritorioId) => solape(pastillas.get(id)!, marco) > 0;
  const dentro = activos.filter(seVe);
  const aLaVista = evitar.filter(seVe);
  const [mx, my] = [tamano.ancho / 2, tamano.alto / 2];
  let mejor: { id: TerritorioId; centro: Punto; coste: number } | null = null;
  for (let y = marco.y1 + my; y <= marco.y2 - my; y += REJILLA)
    for (let x = marco.x1 + mx; x <= marco.x2 - mx; x += REJILLA) {
      const caja = cajaDe(tamano, [x, y]);
      const partes = (cajas: Iterable<Caja>) => [...cajas].map((otra) => solape(caja, otra) / area);
      const tapados = partes(aLaVista.map((id) => pastillas.get(id)!)).filter((parte) => parte > 0);
      const coste =
        60 * tapados.length +
        tapar(partes(botones)) +
        10 * suma(partes(nombres.values())) +
        confundir(partes(nombres.values())) +
        3 * suma(partes(pastillas.values()));
      for (const id of dentro) {
        const total = coste + Math.abs(separacion(caja, pastillas.get(id)!) - AIRE_AVISO) / 40;
        if (!mejor || total < mejor.coste) mejor = { id, centro: [x, y], coste: total };
      }
    }
  return mejor && { id: mejor.id, centro: mejor.centro };
}

/** Lo que forma la rueda de un territorio. */
export interface PiezasRueda {
  /** Lo que va en el centro, encima de la pastilla; null si solo se ve la pastilla. */
  centro: Tamano | null;
  /** Los botones, en orden. El primero va arriba y los demás siguen las agujas del reloj. */
  opciones: readonly Tamano[];
  /** Una explicación, junto a los botones. */
  nota: Tamano | null;
}

/** Centro de cada pieza, respecto al de la pastilla. */
export interface SitioRueda {
  centro: Punto;
  opciones: readonly Punto[];
  nota: Punto | null;
}

/** De la pastilla al centro de cada botón, si no hay nada en medio. */
export const RADIO_RUEDA = 88;
const HUECO_RUEDA = 8;
/** Lo que se aleja un botón si en su sitio tapa algo. */
const ALEJARSE = [0, 16, 34, 56, 84] as const;
const PASO_ANGULO = 15;
/** Cuánto y cada cuánto puede apartarse de la pastilla el centro de la rueda. */
const DESVIO_CENTRO = 96;
const PASO_CENTRO = 24;
/** Lo que cuesta poner una pieza encima de otra: más que cualquier otra cosa. */
const PISADA = 1000;

const crecer = (caja: Caja, n: number): Caja => ({
  x1: caja.x1 - n,
  x2: caja.x2 + n,
  y1: caja.y1 - n,
  y2: caja.y2 + n,
});

/**
 * Reparte las piezas de la rueda alrededor de un territorio sin salirse de la pantalla y sin tapar
 * los que intervienen en la orden.
 */
export function colocarRueda(
  id: TerritorioId,
  { centro, opciones, nota }: PiezasRueda,
  { pastillas, nombres, botones, marco }: Escena,
  intervienen: ReadonlySet<TerritorioId>,
): SitioRueda {
  const suya = pastillas.get(id)!;
  const [cx, cy] = [(suya.x1 + suya.x2) / 2, (suya.y1 + suya.y2) / 2];
  const otras = [...pastillas].filter(([otro]) => otro !== id);
  const importantes = otras.filter(([otro]) => intervienen.has(otro)).map(([, c]) => crecer(c, 3));
  const demas = otras.filter(([otro]) => !intervienen.has(otro)).map(([, c]) => c);
  const suNombre = nombres.get(id);

  const costeDe = (caja: Caja, puestas: readonly Caja[], tapaElCentro: boolean) => {
    const area = (caja.x2 - caja.x1) * (caja.y2 - caja.y1);
    const pisadas = (cajas: readonly Caja[]) => cajas.filter((otra) => chocan(caja, otra)).length;
    return (
      600 * (1 - solape(caja, marco) / area) +
      PISADA * pisadas(puestas) +
      (tapaElCentro ? 0 : 200 * pisadas([suya])) +
      60 * pisadas(importantes) +
      30 * pisadas(botones) +
      3 * pisadas(demas) +
      (suNombre && !tapaElCentro ? 5 * pisadas([suNombre]) : 0)
    );
  };

  /** El punto más cercano en el que una pieza no se sale de la pantalla. */
  const dentro = ({ ancho, alto }: Tamano, [x, y]: Punto): Punto => [
    Math.min(Math.max(x, marco.x1 + ancho / 2), marco.x2 - ancho / 2),
    Math.min(Math.max(y, marco.y1 + alto / 2), marco.y2 - alto / 2),
  ];

  /** El mejor sitio para una pieza alrededor de `base`, empezando por su ángulo. */
  const alrededor = (
    base: Caja,
    { ancho, alto }: Tamano,
    preferido: number,
    puestas: readonly Caja[],
    minimo: number,
  ) => {
    const [bx, by] = [(base.x1 + base.x2) / 2, (base.y1 + base.y2) / 2];
    let mejor = { punto: [bx, by] as Punto, coste: Infinity };
    for (let giro = 0; giro < 360; giro += PASO_ANGULO) {
      const angulo = ((preferido + giro) * Math.PI) / 180;
      const [dx, dy] = [Math.cos(angulo), Math.sin(angulo)];
      // Lo justo para no pisar la base en esa dirección.
      const pegada = Math.min(
        ((base.x2 - base.x1 + ancho) / 2 + HUECO_RUEDA) / Math.max(Math.abs(dx), 0.001),
        ((base.y2 - base.y1 + alto) / 2 + HUECO_RUEDA) / Math.max(Math.abs(dy), 0.001),
      );
      for (const lejos of ALEJARSE) {
        const distancia = Math.max(minimo, pegada) + lejos;
        const punto = dentro({ ancho, alto }, [bx + dx * distancia, by + dy * distancia]);
        const coste =
          costeDe(cajaDe({ ancho, alto }, punto), puestas, false) +
          (Math.min(giro, 360 - giro) / PASO_ANGULO) * 0.35 +
          lejos * 0.06;
        if (coste < mejor.coste) mejor = { punto, coste };
      }
    }
    if (mejor.coste < PISADA) return mejor;
    // Alrededor no queda sitio: vale el hueco más cercano de la pantalla.
    for (let y = marco.y1 + alto / 2; y <= marco.y2 - alto / 2; y += REJILLA)
      for (let x = marco.x1 + ancho / 2; x <= marco.x2 - ancho / 2; x += REJILLA) {
        const coste =
          costeDe(cajaDe({ ancho, alto }, [x, y]), puestas, false) +
          Math.hypot(x - bx, y - by) * 0.06;
        if (coste < mejor.coste) mejor = { punto: [x, y], coste };
      }
    return mejor;
  };

  const repartir = (desvio: Punto) => {
    const nucleo = centro ? cajaDe(centro, dentro(centro, [cx + desvio[0], cy + desvio[1]])) : suya;
    let coste = centro
      ? costeDe(nucleo, [], true) + Math.hypot(...(desvio as [number, number])) * 0.08
      : 0;
    const puestas: Caja[] = centro ? [crecer(nucleo, HUECO_RUEDA - 2)] : [];
    const puntos = opciones.map((tamano, i) => {
      const preferido = -90 + (360 * i) / opciones.length;
      const mejor = alrededor(nucleo, tamano, preferido, puestas, centro ? 0 : RADIO_RUEDA);
      coste += mejor.coste;
      puestas.push(crecer(cajaDe(tamano, mejor.punto), HUECO_RUEDA - 2));
      return mejor.punto;
    });
    return { nucleo, coste, puntos, puestas };
  };

  let mejor = repartir([0, 0]);
  if (centro)
    for (let dx = -DESVIO_CENTRO; dx <= DESVIO_CENTRO; dx += PASO_CENTRO)
      for (let dy = -DESVIO_CENTRO; dy <= DESVIO_CENTRO; dy += PASO_CENTRO) {
        const otro = repartir([dx, dy]);
        if (otro.coste < mejor.coste) mejor = otro;
      }

  const { nucleo, puntos, puestas } = mejor;
  const relativo = ([x, y]: Punto): Punto => [x - cx, y - cy];
  return {
    centro: relativo([(nucleo.x1 + nucleo.x2) / 2, (nucleo.y1 + nucleo.y2) / 2]),
    opciones: puntos.map(relativo),
    nota: nota && relativo(alrededor(nucleo, nota, 90, puestas, RADIO_RUEDA / 2).punto),
  };
}

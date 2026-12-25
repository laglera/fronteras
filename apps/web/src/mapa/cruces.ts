import { VECINOS, type TerritorioId } from '@fronteras/shared';
import { TERRITORIOS, type Nivel, type Punto } from './datos';

/*
 * Las rutas marítimas que dan la vuelta al mundo: salen por un borde del mapa y entran por el otro.
 * Cada orilla lleva una etiqueta que dice adónde se va por ahí.
 */

export interface Orilla {
  territorio: TerritorioId;
  adonde: TerritorioId;
  texto: string;
  lado: 'izquierda' | 'derecha';
  puerto: Punto;
  /** Por dónde sale del mapa. En las dos orillas, a la misma altura. */
  borde: Punto;
  /** Alturas de la etiqueta. De lejos se aparta de las pastillas. */
  alto: number;
  altoDeLejos: number;
}

export const ORILLAS_DE_CRUCE: readonly Orilla[] = [
  {
    territorio: 'alaska-y-canada-oeste',
    adonde: 'lejano-oriente',
    texto: 'a Lejano Oriente',
    lado: 'izquierda',
    puerto: [14.6, 208.4],
    borde: [0, 246],
    alto: 250,
    altoDeLejos: 40,
  },
  {
    territorio: 'lejano-oriente',
    adonde: 'alaska-y-canada-oeste',
    texto: 'a Alaska',
    lado: 'derecha',
    puerto: [1424, 185.1],
    borde: [1440, 246],
    alto: 250,
    altoDeLejos: 40,
  },
  {
    territorio: 'australia',
    adonde: 'argentina-y-chile',
    texto: 'a Argentina',
    lado: 'derecha',
    puerto: [1290.3, 602],
    borde: [1440, 590],
    alto: 594,
    altoDeLejos: 640,
  },
  {
    territorio: 'argentina-y-chile',
    adonde: 'australia',
    texto: 'a Australia',
    lado: 'izquierda',
    puerto: [389.4, 614.8],
    borde: [0, 590],
    alto: 594,
    altoDeLejos: 640,
  },
];

export const sitioDeOrilla = ({ borde, alto, altoDeLejos }: Orilla, nivel: Nivel): Punto => [
  borde[0],
  nivel === 'lejos' ? altoDeLejos : alto,
];

/** Por dónde se sale y por dónde se entra al ir de un territorio a otro, si se da la vuelta. */
export function cruce(
  desde: TerritorioId,
  hasta: TerritorioId,
): { salida: Punto; entrada: Punto } | null {
  const orilla = (a: TerritorioId, b: TerritorioId) =>
    ORILLAS_DE_CRUCE.find((o) => o.territorio === a && o.adonde === b);
  const [salida, entrada] = [orilla(desde, hasta), orilla(hasta, desde)];
  return salida && entrada ? { salida: salida.borde, entrada: entrada.borde } : null;
}

/**
 * Lo que hay que ver de una orden que sale de `desde`. Al otro lado del mundo no cabe todo a la vez:
 * si ya se ha elegido adónde, se mira allí; si no, por dónde se sale.
 */
export function aLaVistaDe(
  desde: TerritorioId | null,
  destino: TerritorioId | null,
  otros: readonly TerritorioId[],
): Punto[] {
  const centro = (id: TerritorioId) => TERRITORIOS[id].etiqueta;
  const vuelta = desde && destino && cruce(desde, destino);
  if (vuelta) return [centro(destino), vuelta.entrada];
  return [
    ...[desde, destino].filter((id) => id !== null).map(centro),
    ...otros.map((id) => (desde && cruce(desde, id)?.salida) || centro(id)),
  ];
}

/** Los que se alcanzan desde alguno de los propios sin dar la vuelta al mundo. */
export const sinCruzar = (
  ids: Iterable<TerritorioId>,
  propios: readonly TerritorioId[],
): TerritorioId[] =>
  [...ids].filter((id) => VECINOS[id].some((v) => propios.includes(v) && !cruce(v, id)));

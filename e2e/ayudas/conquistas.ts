import { motor } from '@fronteras/engine';
import {
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  type Accion,
  type Evento,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { Persona } from './persona';

/*
 * Lo que la pantalla promete antes de conquistar. Las cuentas y los textos se escriben aquí de nuevo
 * a propósito: si se tomaran de la interfaz, un error suyo no se vería.
 */

export type Ataque = Extract<Accion, { tipo: 'atacar' }>;
export type Conquista = Extract<Evento, { tipo: 'conquista' }>;

/** Las que se quedan siempre en un territorio propio, y en el que se acaba de conquistar. */
export const GUARNICION = 3;

export const tropas = (n: number) => `${n} ${n === 1 ? 'tropa' : 'tropas'}`;

/** Lo que cuesta conquistar un territorio: sus tropas y las que se quedan en él. */
export const costeDe = (vista: VistaPartida, id: TerritorioId) =>
  vista.territorios[id].tropas + GUARNICION;

export const tropasNuevas = (vista: VistaPartida): number =>
  vista.jugadores.find((j) => j.id === vista.yo)!.tropasNuevas;

export const misTerritorios = (vista: VistaPartida): TerritorioId[] =>
  TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo);

/** Tropas que pueden salir ahora de un territorio propio. */
export const libresEn = (vista: VistaPartida, id: TerritorioId): number => {
  const { tropas: hay, agotadas } = vista.territorios[id];
  return Math.max(0, hay - Math.max(agotadas, GUARNICION));
};

export interface Opcion {
  origen: TerritorioId;
  destino: TerritorioId;
  coste: number;
  /** Las que pueden salir ya del origen. */
  libres: number;
  /** Las que pueden salir si antes se refuerza con todas las que quedan. */
  maximo: number;
}

/** Vecinos ajenos a los que se podría atacar desde cada territorio, lleguen o no las tropas. */
export function fronterasAbiertas(vista: VistaPartida): Opcion[] {
  const aliados = vista.pactos.filter((p) => p.jugadores.includes(vista.yo)).flatMap((p) => p.jugadores);
  return misTerritorios(vista).flatMap((origen) =>
    VECINOS[origen]
      .filter((destino) => {
        const { dueno } = vista.territorios[destino];
        return dueno !== vista.yo && (dueno === null || !aliados.includes(dueno));
      })
      .map((destino) => {
        const libres = libresEn(vista, origen);
        const maximo = libres + tropasNuevas(vista);
        return { origen, destino, coste: costeDe(vista, destino), libres, maximo };
      }),
  );
}

/** Todo lo que se puede conquistar en este momento. En la primera ronda, nada. */
export const conquistasPosibles = (vista: VistaPartida): Opcion[] =>
  vista.ronda === 1 ? [] : fronterasAbiertas(vista).filter((o) => o.maximo >= o.coste);

/** Territorios que deben brillar. */
export const conquistables = (vista: VistaPartida): TerritorioId[] => {
  const destinos = new Set(conquistasPosibles(vista).map((o) => o.destino));
  return TERRITORIO_IDS.filter((id) => destinos.has(id));
};

/** Territorio propio desde el que se puede conquistar algo. */
export function frontera({ vista }: Persona): TerritorioId {
  const [opcion] = conquistasPosibles(vista);
  if (!opcion) throw new Error('No hay nada que conquistar.');
  return opcion.origen;
}

/** Un territorio propio del que pueden salir tropas hacia otro, y ese otro. */
export function movimientoPosible(vista: VistaPartida) {
  for (const origen of misTerritorios(vista)) {
    const { mover } = motor.opcionesTerritorio(vista, vista.yo, origen);
    const [destino] = mover.destinos;
    if (destino) return { origen, destino, maximo: mover.maximo };
  }
  return null;
}

/** El botón que conquista: lo que cuesta y las que hay, o cuántas hay que poner antes. */
export const botonConquistar = ({ libres }: Opcion, enviadas: number, contando = false): string =>
  enviadas > libres
    ? `Reforzar ${enviadas - libres} y conquistar por ${enviadas}`
    : // Al elegir cuántas, el número está en el centro de la rueda.
      contando
      ? 'Conquistar'
      : `Conquistar cuesta ${enviadas}, hay ${libres} ${libres === 1 ? 'libre' : 'libres'}`;

/** Lo que se lee antes de confirmar. */
export function consecuenciaEsperada(
  vista: VistaPartida,
  { origen, destino, libres }: Opcion,
  enviadas: number,
) {
  const mueren = vista.territorios[destino].tropas;
  const enOrigen = vista.territorios[origen].tropas - Math.min(enviadas, libres);
  return `Pierdes ${tropas(mueren)}. Quedan ${enviadas - mueren} en ${MAPA[destino].nombre} y ${enOrigen} en ${MAPA[origen].nombre}. Ganas +${MAPA[destino].tamano === 'grande' ? 2 : 1} por turno`;
}

/** Por qué no se puede conquistar algo que cuesta demasiado. */
export function motivoEsperado(vista: VistaPartida, { origen, coste, maximo }: Opcion): string {
  const n = coste - maximo;
  const { agotadas } = vista.territorios[origen];
  const descansan = agotadas === 1 ? '1 de sus tropas descansa' : `${agotadas} de sus tropas descansan`;
  return (
    `Te ${n === 1 ? 'falta' : 'faltan'} ${tropas(n)}: ` +
    `cuesta ${coste} y desde ${MAPA[origen].nombre} puedes enviar ${maximo}.` +
    (agotadas ? ` ${descansan} hasta tu próximo turno.` : '')
  );
}

/** Lo que se lee sobre el mapa después de conquistar. */
export function resultadoEsperado({ destino, enviadas, bajas }: Conquista) {
  const quedan = enviadas - bajas;
  return {
    titulo: `Has conquistado ${MAPA[destino].nombre}`,
    texto: `Pierdes ${tropas(bajas)}. ${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} allí.`,
  };
}

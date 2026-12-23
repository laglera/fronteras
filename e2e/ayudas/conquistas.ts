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

const tropas = (n: number) => `${n} ${n === 1 ? 'tropa' : 'tropas'}`;

/** Lo que cuesta conquistar un territorio: sus tropas y su población. */
export const costeDe = (vista: VistaPartida, id: TerritorioId) =>
  vista.territorios[id].tropas + MAPA[id].poblacion;

export const porColocar = (vista: VistaPartida): number =>
  vista.jugadores.find((j) => j.id === vista.yo)!.porColocar;

export const misTerritorios = (vista: VistaPartida): TerritorioId[] =>
  TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo);

/** Tropas que pueden salir ahora de un territorio propio. */
export const libresEn = (vista: VistaPartida, id: TerritorioId): number => {
  const { tropas: hay, agotadas } = vista.territorios[id];
  return hay - Math.max(agotadas, MAPA[id].poblacion);
};

export interface Opcion {
  origen: TerritorioId;
  destino: TerritorioId;
  coste: number;
  /** Las que pueden salir ya del origen. */
  libres: number;
  /** Las que pueden salir si antes se colocan ahí todas las que quedan. */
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
        const maximo = libres + porColocar(vista);
        return { origen, destino, coste: costeDe(vista, destino), libres, maximo };
      }),
  );
}

/** Todo lo que se puede conquistar en este momento. */
export const conquistasPosibles = (vista: VistaPartida): Opcion[] =>
  fronterasAbiertas(vista).filter((o) => o.maximo >= o.coste);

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

/** Frase que debe leerse antes de confirmar. */
export function fraseEsperada(vista: VistaPartida, o: Opcion): RegExp {
  const defienden = vista.territorios[o.destino].tropas;
  if (o.maximo >= o.coste) {
    return new RegExp(
      `^Cuesta ${o.coste}: ${defienden} por sus tropas y ${MAPA[o.destino].poblacion} por su población\\.`,
    );
  }
  const n = o.coste - o.maximo;
  return new RegExp(`^Te ${n === 1 ? 'falta' : 'faltan'} ${tropas(n)}: cuesta ${o.coste} `);
}

/** Lo que se lee sobre el mapa después de conquistar. */
export function resultadoEsperado({ destino, enviadas, bajas }: Conquista) {
  const quedan = enviadas - bajas;
  return {
    titulo: `Has conquistado ${MAPA[destino].nombre}`,
    texto: `Pierdes ${tropas(bajas)}. ${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} allí.`,
  };
}

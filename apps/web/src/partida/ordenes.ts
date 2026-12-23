import {
  TERRITORIO_IDS,
  VECINOS,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { Consultas } from '../motor/consultas';
import { jugadorDe } from '../jugadores';

/*
 * Qué se puede ordenar en el turno propio. Son cuentas para informar: decide el servidor.
 */

/** Qué se puede hacer desde cada territorio propio. */
export type Opciones = ReadonlyMap<TerritorioId, OpcionesTerritorio>;

export const opcionesPropias = (consultas: Consultas, vista: VistaPartida): Opciones =>
  new Map(
    TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).map((id) => [
      id,
      consultas.opcionesTerritorio(vista, vista.yo, id),
    ]),
  );

/** Una forma de conquistar un territorio: desde cuál y con cuántas tropas se cuenta. */
export interface Plan {
  origen: TerritorioId;
  destino: TerritorioId;
  /** Tropas que hay que enviar. */
  coste: number;
  /** Las que pueden salir ahora mismo del origen. */
  libres: number;
  /** Las que se pueden enviar si antes se refuerza con todas las nuevas que quedan. */
  maximo: number;
}

export const alcanza = ({ coste, maximo }: Plan) => maximo >= coste;

/** Conquistas pensables desde un territorio, lleguen o no las tropas. */
export function planesDesde(opciones: Opciones, origen: TerritorioId): readonly Plan[] {
  const propias = opciones.get(origen);
  if (!propias) return [];
  const libres = propias.atacar.maximo;
  return propias.atacar.destinos
    .filter(({ motivo }) => !motivo || motivo.codigo === 'tropasInsuficientes')
    .map(({ territorio, coste }) => ({
      origen,
      destino: territorio,
      coste,
      libres,
      maximo: libres + propias.reforzar.maximo,
    }));
}

/** Formas de conquistar un territorio, de mejor a peor: una por cada vecino propio. */
export function planesContra(opciones: Opciones, destino: TerritorioId): readonly Plan[] {
  const tropasNuevas = ({ coste, libres }: Plan) => Math.max(0, coste - libres);
  return VECINOS[destino]
    .flatMap((origen) => planesDesde(opciones, origen).filter((p) => p.destino === destino))
    .sort((a, b) => tropasNuevas(a) - tropasNuevas(b) || b.libres - a.libres);
}

/** Lo que se puede conquistar ahora mismo, reforzando antes si hace falta. */
export const conquistables = (opciones: Opciones): ReadonlySet<TerritorioId> =>
  new Set(
    [...opciones.keys()].flatMap((origen) =>
      planesDesde(opciones, origen)
        .filter(alcanza)
        .map((p) => p.destino),
    ),
  );

/** Aliado al que pertenece un territorio, o null. */
export function aliadoEn(vista: VistaPartida, id: TerritorioId) {
  const { dueno } = vista.territorios[id];
  const aliado =
    dueno !== vista.yo &&
    vista.pactos.some((p) => p.jugadores.some((j) => j === dueno) && p.jugadores.includes(vista.yo));
  return aliado ? jugadorDe(vista, dueno) : null;
}

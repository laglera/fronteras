import { MAPA, type TerritorioId } from '@fronteras/shared';
import type { Enfoque } from '../mapa/Capas';
import { plural, tropas } from '../textos';
import { alcanza, planesDesde } from './ordenes';
import type { Turno } from './useTurno';

/*
 * Lo que se dice y se destaca en cada momento del turno propio.
 */

type Situacion = Pick<Turno, 'mio' | 'orden' | 'elegido' | 'opciones' | 'alcanzables'>;

const NADIE: ReadonlySet<TerritorioId> = new Set();

export function enfoqueDe({ mio, orden, elegido, opciones, alcanzables }: Situacion): Enfoque {
  const comun = { atenuar: true, origen: null, destino: null, mirado: null, activos: NADIE };
  switch (orden?.tipo) {
    case 'propio': {
      const objetivos = planesDesde(opciones, orden.id).filter(alcanza);
      return { ...comun, mirado: orden.id, activos: new Set(objetivos.map((p) => p.destino)) };
    }
    case 'atacar':
      return { ...comun, origen: orden.plan.origen, destino: orden.id };
    case 'ajeno':
      return { ...comun, mirado: orden.id };
    case 'mover':
      return {
        ...comun,
        origen: orden.origen,
        destino: orden.destino,
        activos: orden.destino ? NADIE : new Set(orden.destinos),
      };
    default:
      return { ...comun, atenuar: false, mirado: elegido, activos: mio ? alcanzables : NADIE };
  }
}

/** Qué significa el brillo, para quien usa un lector de pantalla. */
export const significado = (orden: Turno['orden']): string =>
  orden?.tipo === 'mover' ? 'puedes mover tropas aquí' : 'puedes conquistarlo';

export interface Frase {
  titulo: string;
  detalle: string;
  /** El detalle avisa de algo que conviene no pasar por alto. */
  grave?: boolean;
}

export const quedanPorColocar = (n: number) =>
  `Te ${n === 1 ? 'queda' : 'quedan'} ${tropas(n)} por colocar.`;

/** Lo que dice la barra durante el turno propio. */
export function fraseDe(turno: Turno): Frase {
  const { orden, alcanzables, opciones, porColocar, nota, dudando } = turno;
  if (dudando)
    return {
      titulo: quedanPorColocar(porColocar),
      detalle: `Si terminas ahora, se ${porColocar === 1 ? 'colocará sola' : 'colocarán solas'} en tu frontera.`,
    };
  if (orden?.tipo === 'mover' && !orden.destino)
    return {
      titulo: `Toca adónde van las tropas de ${MAPA[orden.origen].nombre}.`,
      detalle: 'Brillan los territorios a los que llegan.',
    };

  const n = alcanzables.size;
  const brillan = `${n === 1 ? 'Brilla el territorio' : `Brillan los ${n} territorios`} que puedes conquistar ahora: toca ${n === 1 ? 'el que brilla' : 'uno'}`;
  const puedeMover = [...opciones.values()].some(({ mover }) => !mover.motivo);
  const { titulo, detalle } = porColocar
    ? {
        titulo: quedanPorColocar(porColocar),
        detalle: n
          ? `${brillan} o refuerza uno tuyo.`
          : 'No llegan para conquistar nada: toca un territorio tuyo para reforzarlo.',
      }
    : n
      ? {
          titulo: `Aún puedes conquistar ${plural(n, 'territorio', 'territorios')}.`,
          detalle: `Toca ${n === 1 ? 'el' : 'uno de los'} que ${n === 1 ? 'brilla' : 'brillan'} o termina el turno.`,
        }
      : {
          titulo: 'Ya no puedes conquistar nada más.',
          detalle: puedeMover
            ? 'Puedes mover tropas entre tus territorios o terminar el turno.'
            : 'Termina el turno.',
        };
  return { titulo, detalle: nota ?? detalle, grave: nota !== null };
}

import {
  BALANCE,
  CONTINENTES,
  MAPA,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { Enfoque } from '../mapa/Capas';
import { plural, tropas } from '../textos';
import { pistaPropia } from './continentes';
import { alcanza, planesDesde } from './ordenes';
import type { Orden, Turno } from './useTurno';

/*
 * Lo que se dice y se destaca en cada momento del turno propio.
 */

type Situacion = Pick<Turno, 'mio' | 'orden' | 'elegido' | 'opciones' | 'alcanzables'>;

const NADIE: ReadonlySet<TerritorioId> = new Set();

export function enfoqueDe({ mio, orden, elegido, opciones, alcanzables }: Situacion): Enfoque {
  const comun = { atenuar: true, origen: null, destino: null, mirado: null, activos: NADIE };
  switch (orden?.tipo) {
    case 'propio': {
      const objetivos = mio ? planesDesde(opciones, orden.id).filter(alcanza) : [];
      return { ...comun, mirado: orden.id, activos: new Set(objetivos.map((p) => p.destino)) };
    }
    case 'apuntar':
      return { ...comun, origen: orden.origen, activos: new Set(orden.destinos) };
    case 'atacar':
      return { ...comun, origen: orden.plan.origen, destino: orden.id };
    case 'reforzar':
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

/** Una frase sobre el territorio que se ha tocado, debajo de su ficha. */
export function consecuencia(
  vista: VistaPartida,
  orden: Orden,
  cantidad: number,
  mio: boolean,
): string | null {
  switch (orden.tipo) {
    case 'atacar': {
      if (!alcanza(orden.plan)) return null;
      const { tropas: defienden } = vista.territorios[orden.id];
      const quedan = cantidad - defienden;
      const continente = CONTINENTES[MAPA[orden.id].continente];
      const completa = continente.territorios.every(
        (t) => t === orden.id || vista.territorios[t].dueno === vista.yo,
      );
      return `Desde ${MAPA[orden.plan.origen].nombre}: pierdes ${tropas(defienden)} y ${quedan === 1 ? 'queda' : 'quedan'} ${quedan} allí.${completa ? ` ${continente.nombre} será tuya: +${BALANCE.continentes[continente.id]} en cada turno.` : ''}`;
    }
    case 'mover':
      return 'Al llegar descansan: no atacan ni se mueven hasta tu próximo turno.';
    case 'propio': {
      const { agotadas } = vista.territorios[orden.id];
      if (agotadas)
        return `${agotadas === 1 ? '1 tropa descansa: no ataca ni se mueve' : `${agotadas} tropas descansan: no atacan ni se mueven`} hasta tu próximo turno.`;
      return mio ? 'Aquí debe quedarse siempre al menos 1 tropa.' : null;
    }
    default:
      return null;
  }
}

export interface Frase {
  titulo: string;
  detalle: string;
  /** El detalle avisa de algo que conviene no pasar por alto. */
  grave?: boolean;
}

/** Lo que dice la barra durante el turno propio si no hay un territorio del que hablar. */
export function fraseDe(turno: Turno, vista: VistaPartida, procedencia: string | null): Frase {
  const { orden, alcanzables, opciones, tropasNuevas, nota, dudando } = turno;
  if (dudando)
    return {
      titulo: `Te ${tropasNuevas === 1 ? 'queda 1 tropa nueva' : `quedan ${tropasNuevas} tropas nuevas`}.`,
      detalle: `Si terminas ahora, ${tropasNuevas === 1 ? 'irá sola' : 'irán solas'} a tu frontera.`,
    };
  if (orden?.tipo === 'mover')
    return {
      titulo: `Toca adónde van las tropas de ${MAPA[orden.origen].nombre}.`,
      detalle: 'Brillan los territorios a los que llegan.',
    };
  if (orden?.tipo === 'apuntar')
    return {
      titulo: `Toca qué quieres conquistar desde ${MAPA[orden.origen].nombre}.`,
      detalle: 'Brillan los territorios a los que llegas.',
    };

  const n = alcanzables.size;
  const puedeMover = [...opciones.values()].some(({ mover }) => !mover.motivo);
  const pista = pistaPropia(vista);
  const conquista = n
    ? `Ya puedes conquistar ${n === 1 ? 'el que brilla: tócalo' : `los ${n} que brillan: toca uno`}, o`
    : 'No llegan para conquistar nada. Toca';
  const { titulo, detalle } = tropasNuevas
    ? {
        titulo: `Tropas nuevas: ${tropasNuevas}`,
        detalle: [procedencia ?? pista, `${conquista} uno tuyo para reforzarlo.`]
          .filter(Boolean)
          .join(' '),
      }
    : n
      ? {
          titulo: `Aún puedes conquistar ${plural(n, 'territorio', 'territorios')}.`,
          detalle: [`${conquista} termina el turno.`, pista].filter(Boolean).join(' '),
        }
      : {
          titulo: 'Ya no puedes conquistar nada más.',
          detalle: puedeMover
            ? 'Puedes mover tropas entre tus territorios o terminar el turno.'
            : 'Termina el turno.',
        };
  return { titulo, detalle: nota ?? detalle, grave: nota !== null };
}

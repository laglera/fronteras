import {
  MAPA,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { Enfoque } from '../mapa/Capas';
import { GUARNICION, plural, sinAtaques, tropas } from '../textos';
import { pistaPropia } from './continentes';
import { loQueSeGana } from './ganancia';
import { alcanza, planesDesde } from './ordenes';
import type { Orden, Turno } from './useTurno';

/*
 * Lo que se dice y se destaca en cada momento del turno propio.
 */

type Situacion = Pick<
  Turno,
  'mio' | 'orden' | 'elegido' | 'opciones' | 'alcanzables' | 'poniendo'
>;

const NADIE: ReadonlySet<TerritorioId> = new Set();

export function enfoqueDe(situacion: Situacion): Enfoque {
  const { mio, orden, elegido, opciones, alcanzables, poniendo } = situacion;
  const comun = { atenuar: true, origen: null, destino: null, mirado: null, activos: NADIE };
  if (poniendo) return { ...comun, activos: new Set(opciones.keys()) };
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
export const significado = ({ orden, poniendo }: Pick<Turno, 'orden' | 'poniendo'>): string =>
  poniendo
    ? 'puedes reforzarlo'
    : orden?.tipo === 'mover'
      ? 'puedes mover tropas aquí'
      : 'puedes conquistarlo';

/** Una frase sobre el territorio que se ha tocado, debajo de su ficha. */
export function consecuencia(
  vista: VistaPartida,
  orden: Orden,
  cantidad: number,
  mio: boolean,
  /** Las que pueden salir de un territorio propio. */
  libres = 0,
): string | null {
  switch (orden.tipo) {
    case 'atacar': {
      if (!alcanza(orden.plan)) return null;
      const { origen, libres: listas } = orden.plan;
      const { tropas: defienden } = vista.territorios[orden.id];
      // Si no bastan las que hay, antes se refuerza con las que faltan.
      const enOrigen = vista.territorios[origen].tropas - Math.min(cantidad, listas);
      return `Pierdes ${tropas(defienden)}. Quedan ${cantidad - defienden} en ${MAPA[orden.id].nombre} y ${enOrigen} en ${MAPA[origen].nombre}. ${loQueSeGana(vista, orden.id)}`;
    }
    case 'mover':
      return 'Al llegar descansan: no atacan ni se mueven hasta tu próximo turno.';
    case 'propio': {
      const { agotadas } = vista.territorios[orden.id];
      if (agotadas)
        return `${agotadas === 1 ? '1 tropa descansa: no ataca ni se mueve' : `${agotadas} tropas descansan: no atacan ni se mueven`} hasta tu próximo turno.`;
      if (!mio) return null;
      return `${GUARNICION} ${libres ? `De aquí ${libres === 1 ? 'puede salir 1' : `pueden salir ${libres}`}.` : 'De aquí no puede salir ninguna.'}`;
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
      titulo: `Te ${tropasNuevas === 1 ? 'queda 1 tropa' : `quedan ${tropasNuevas} tropas`} para reforzar.`,
      detalle: `Si terminas ahora, ${tropasNuevas === 1 ? 'irá sola' : 'irán solas'} a tu frontera.`,
    };
  if (turno.poniendo)
    return {
      titulo: 'Toca dónde quieres poner las tropas.',
      detalle: 'Brillan todos tus territorios. Refuerza sobre todo los que tienen rivales al lado.',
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
  const unir = (...partes: (string | null)[]) => partes.filter(Boolean).join(' ');
  const { titulo, detalle } = sinAtaques(vista)
    ? {
        titulo: 'Ronda 1: sin ataques.',
        detalle: tropasNuevas
          ? unir(procedencia, 'Prepara tus fronteras: toca un territorio tuyo para reforzarlo.')
          : `${puedeMover ? 'Puedes mover tropas hacia tus fronteras o terminar el turno.' : 'Termina el turno.'} En la ronda 2 ya se ataca.`,
      }
    : tropasNuevas
      ? {
          titulo: 'Refuerza y conquista.',
          detalle: unir(procedencia ?? pista, `${conquista} uno tuyo para reforzarlo.`),
        }
      : n
        ? {
            titulo: `Aún puedes conquistar ${plural(n, 'territorio', 'territorios')}.`,
            detalle: unir(`${conquista} termina el turno.`, pista),
          }
        : {
            titulo: 'Ya no puedes conquistar nada más.',
            detalle: puedeMover
              ? 'Puedes mover tropas entre tus territorios o terminar el turno.'
              : 'Termina el turno.',
          };
  return { titulo, detalle: nota ?? detalle, grave: nota !== null };
}

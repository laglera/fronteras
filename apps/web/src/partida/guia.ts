import { MAPA, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import type { Enfoque } from '../mapa/Capas';
import { jugadorDe } from '../jugadores';
import { plural, tropas } from '../textos';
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
      const objetivos = opciones
        .get(orden.id)!
        .atacar.destinos.filter(({ motivo }) => !motivo)
        .map((d) => d.territorio);
      return { ...comun, mirado: orden.id, activos: new Set(objetivos) };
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
export function significado(orden: Turno['orden']): string {
  if (orden?.tipo === 'mover') return 'puedes mover tropas aquí';
  return orden ? 'puedes atacarlo' : 'puedes conquistarlo';
}

export interface Frase {
  titulo: string;
  detalle: string;
  /** El detalle avisa de algo que conviene no pasar por alto. */
  grave?: boolean;
}

/** Lo que dice la barra durante el turno propio. */
export function fraseDe(vista: VistaPartida, turno: Turno): Frase {
  const { orden, alcanzables, opciones, porReclutar, nota, dudando } = turno;
  const oro = jugadorDe(vista, vista.yo)?.oro ?? 0;
  if (dudando)
    return {
      titulo: `Te quedan ${oro} de oro: puedes reclutar ${tropas(porReclutar)}.`,
      detalle: 'Toca un territorio tuyo para reclutar en él.',
    };
  if (orden?.tipo === 'mover' && !orden.destino)
    return {
      titulo: `Toca adónde van las tropas de ${MAPA[orden.origen].nombre}.`,
      detalle: 'Brillan los territorios a los que llegan.',
    };

  const recursos = porReclutar
    ? `Tienes ${oro} de oro: puedes reclutar ${tropas(porReclutar)}.`
    : `Tienes ${oro} de oro: no puedes reclutar más en este turno.`;
  const detalle = nota ?? recursos;
  const grave = nota !== null;
  if (alcanzables.size)
    return {
      titulo: `Puedes conquistar ${plural(alcanzables.size, 'territorio', 'territorios')}. Toca uno de los que brillan.`,
      detalle,
      grave,
    };
  const [prohibido] = [...opciones.values()].flatMap(({ atacar: { motivo } }) =>
    motivo?.codigo === 'ataqueProhibidoPrimeraRonda' ? [motivo.mensaje] : [],
  );
  if (prohibido) return { titulo: prohibido, detalle, grave };
  return {
    titulo: porReclutar
      ? 'Ninguna conquista es segura ahora. Refuerza tus territorios.'
      : 'Ya no hay conquistas seguras. Mueve tropas o termina el turno.',
    detalle,
    grave,
  };
}

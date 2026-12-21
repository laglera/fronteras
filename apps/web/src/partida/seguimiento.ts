import type { Evento, VistaPartida } from '@fronteras/shared';
import type { Jugada } from '../mapa/Mapamundi';
import type { EntradaCronica } from '../red/tipos';

/** Órdenes del turno en curso, si lo juega otra persona o un bot. La última, al final. */
export function ordenesAjenas(
  cronica: readonly EntradaCronica[],
  vista: VistaPartida,
): readonly EntradaCronica[] {
  const { jugadorId } = vista.turno;
  if (jugadorId === vista.yo || vista.fase !== 'enCurso') return [];
  const inicio = cronica.findLastIndex(
    ({ evento }) => evento.tipo === 'turnoIniciado' && evento.jugadorId === jugadorId,
  );
  return cronica.slice(inicio + 1).filter(({ evento }) => jugadaDe(evento)?.jugadorId === jugadorId);
}

/** Dónde ocurre una orden, para señalarla en el mapa. */
export function jugadaDe(evento: Evento): Jugada | null {
  switch (evento.tipo) {
    case 'combate': {
      const { atacante, origen, destino } = evento.informe;
      return { jugadorId: atacante, origen, destino };
    }
    case 'movimiento':
      return { jugadorId: evento.jugadorId, origen: evento.origen, destino: evento.destino };
    case 'reclutamiento':
    case 'fortificacion':
      return { jugadorId: evento.jugadorId, origen: null, destino: evento.territorio };
    default:
      return null;
  }
}

import type { CodigoMotor, ErrorMotor, JugadorId, Tablero } from '@fronteras/shared';
import { buscarJugador } from './tablero';

/** El mensaje se enseña tal cual a quien juega. */
export function error(codigo: CodigoMotor, mensaje: string): ErrorMotor {
  return { codigo, mensaje };
}

/** ¿Sigue este jugador en una partida en curso? No mira de quién es el turno. */
export function errorDeParticipante(tablero: Tablero, jugadorId: JugadorId): ErrorMotor | null {
  if (tablero.fase === 'terminada') {
    return error('partidaTerminada', 'La partida ya ha terminado.');
  }
  const jugador = buscarJugador(tablero, jugadorId);
  if (!jugador) return error('jugadorDesconocido', 'No estás en esta partida.');
  if (jugador.eliminado) {
    return error('jugadorEliminado', 'Te has quedado sin territorios y ya no puedes actuar.');
  }
  return null;
}

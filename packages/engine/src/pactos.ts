import type {
  ErrorMotor,
  EstadoPartida,
  JugadorId,
  OperacionDiplomatica,
  ResultadoMotor,
  Tablero,
  TerritorioId,
  VistaPartida,
} from '@fronteras/shared';

/*
 * Único punto de contacto entre los pactos y el resto de las reglas. Los pactos aún no están
 * disponibles, así que cada función devuelve el valor neutro.
 *
 * El suministro usa `aliadoDe`; el combate y su vista previa, `apoyoAliado`; y la validación de
 * ataques, `bloqueoPorPacto`.
 */

/** Jugador cuyos territorios también dan paso al suministro, o null si no hay alianza. */
export function aliadoDe(_tablero: Tablero, _jugadorId: JugadorId): JugadorId | null {
  return null;
}

/** Tropas que el aliado del defensor suma a la defensa de un territorio. */
export function apoyoAliado(_tablero: Tablero, _atacado: TerritorioId): number {
  return 0;
}

/** Motivo por el que un pacto vigente impide el ataque, o null si no lo impide. */
export function bloqueoPorPacto(
  _tablero: Tablero,
  _atacante: JugadorId,
  _defensor: JugadorId | null,
): ErrorMotor | null {
  return null;
}

const NO_DISPONIBLES: ErrorMotor = {
  codigo: 'pactosNoDisponibles',
  mensaje: 'Los pactos no están disponibles en esta partida.',
};

export function comprobarDiplomacia(
  _vista: VistaPartida,
  _operacion: OperacionDiplomatica,
): ErrorMotor | null {
  return NO_DISPONIBLES;
}

export function aplicarDiplomacia(
  _estado: EstadoPartida,
  _jugadorId: JugadorId,
  _operacion: OperacionDiplomatica,
): ResultadoMotor {
  return { ok: false, error: NO_DISPONIBLES };
}

export function elegirDiplomaciaBot(_vista: VistaPartida): OperacionDiplomatica | null {
  return null;
}

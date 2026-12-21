import {
  BALANCE,
  VECINOS,
  type ErrorMotor,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Pacto,
  type Tablero,
  type TerritorioId,
  type TipoPacto,
} from '@fronteras/shared';
import { error } from './errores';
import { buscarJugador, jugadorDe } from './tablero';

/*
 * Efectos de los pactos en el resto de las reglas y su mantenimiento. Las operaciones de los
 * jugadores están en `diplomacia.ts`.
 *
 * `tablero.pactos` solo contiene pactos vigentes: los que terminan se quitan en el momento.
 */

const REGLAS = BALANCE.pactos;

const NOMBRE: Record<TipoPacto, string> = {
  noAgresion: 'un pacto de no agresión',
  alianza: 'una alianza',
};

const participa = (pacto: Pacto, jugadorId: JugadorId) => pacto.jugadores.includes(jugadorId);

const pactosEntre = (tablero: Tablero, a: JugadorId, b: JugadorId) =>
  tablero.pactos.filter((p) => participa(p, a) && participa(p, b));

/** Jugador cuyos territorios también dan paso al suministro, o null si no hay alianza. */
export function aliadoDe(tablero: Tablero, jugadorId: JugadorId): JugadorId | null {
  const alianza = tablero.pactos.find((p) => p.tipo === 'alianza' && participa(p, jugadorId));
  return alianza?.jugadores.find((j) => j !== jugadorId) ?? null;
}

/** Tropas que el aliado del defensor suma a la defensa de un territorio. */
export function apoyoAliado(tablero: Tablero, atacado: TerritorioId): number {
  const { dueno } = tablero.territorios[atacado];
  const aliado = dueno === null ? null : aliadoDe(tablero, dueno);
  if (aliado === null) return 0;
  const cercanas = VECINOS[atacado]
    .map((id) => tablero.territorios[id])
    .filter((t) => t.dueno === aliado)
    .reduce((suma, t) => suma + t.tropas, 0);
  return Math.floor(cercanas * REGLAS.apoyoDefensivo);
}

/** Motivo por el que un pacto vigente impide el ataque, o null si no lo impide. */
export function bloqueoPorPacto(
  tablero: Tablero,
  atacante: JugadorId,
  defensor: JugadorId | null,
): ErrorMotor | null {
  if (defensor === null) return null;
  const [pacto] = pactosEntre(tablero, atacante, defensor);
  if (!pacto) return null;
  const { apodo } = jugadorDe(tablero, defensor);
  return error(
    'pactoVigente',
    `Tienes ${NOMBRE[pacto.tipo]} con ${apodo}. Para atacar, antes tienes que romper el pacto.`,
  );
}

/** Con muy pocos jugadores activos no puede haber pactos. */
function hayPactos(tablero: Tablero): boolean {
  return tablero.jugadores.filter((j) => !j.eliminado).length > REGLAS.activosSinPactos;
}

/**
 * Motivo por el que `yo` no puede firmar ahora ese pacto con `otro`, o null si puede. Se comprueba
 * al proponer y al aceptar, y mira a las dos partes.
 */
export function errorDeFirma(
  tablero: Tablero,
  yo: JugadorId,
  otro: JugadorId,
  tipo: TipoPacto,
): ErrorMotor | null {
  if (!hayPactos(tablero)) {
    return error('pactosNoDisponibles', 'Quedáis dos jugadores, así que ya no hay pactos.');
  }
  if (yo === otro) return error('jugadorDesconocido', 'No puedes firmar un pacto contigo.');
  const rival = buscarJugador(tablero, otro);
  if (!rival) return error('jugadorDesconocido', 'Ese jugador no está en la partida.');
  if (rival.eliminado) {
    return error('jugadorEliminado', `${rival.apodo} se ha quedado sin territorios.`);
  }

  const vetadoHasta = (id: JugadorId) => {
    const hasta = jugadorDe(tablero, id).sinPactosHastaRonda;
    return hasta !== null && tablero.ronda <= hasta ? hasta : null;
  };
  const miVeto = vetadoHasta(yo);
  if (miVeto !== null) {
    return error(
      'pactosVetados',
      `Has traicionado un pacto y no puedes firmar otro hasta que acabe la ronda ${miVeto}.`,
    );
  }
  const suVeto = vetadoHasta(otro);
  if (suVeto !== null) {
    return error(
      'pactosVetados',
      `${rival.apodo} ha traicionado un pacto y no puede firmar otro hasta que acabe la ronda ${suVeto}.`,
    );
  }

  if (pactosEntre(tablero, yo, otro).some((p) => p.tipo === tipo)) {
    return error('pactoDuplicado', `Ya tienes ${NOMBRE[tipo]} con ${rival.apodo}.`);
  }
  const completo = (id: JugadorId) =>
    tablero.pactos.filter((p) => p.tipo === tipo && participa(p, id)).length >=
    REGLAS.maximoPorTipo;
  if (completo(yo)) {
    return error('limitePactos', `Ya tienes ${NOMBRE[tipo]} con otro jugador y no caben más.`);
  }
  if (completo(otro)) {
    return error(
      'limitePactos',
      `${rival.apodo} ya tiene ${NOMBRE[tipo]} con otro jugador y no caben más.`,
    );
  }
  return null;
}

/**
 * Caducan las propuestas que ya nadie podría aceptar: por el cupo, por un veto o porque una de las
 * partes ya no juega. Así, toda propuesta pendiente se puede aceptar.
 */
export function retirarPropuestasImposibles(estado: EstadoPartida, eventos: Evento[]): void {
  retirarPropuestas(
    estado,
    (p) => errorDeFirma(estado, p.para, p.de, p.tipo) !== null,
    eventos,
  );
}

/** Se llama justo después de contar el turno que acaba de terminar `jugadorId`. */
export function caducarPropuestas(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  eventos: Evento[],
): void {
  const { turnosTerminados } = jugadorDe(estado, jugadorId);
  retirarPropuestas(
    estado,
    (p) => p.para === jugadorId && p.caducaConTurnos <= turnosTerminados,
    eventos,
  );
}

function retirarPropuestas(
  estado: EstadoPartida,
  sobra: (propuesta: EstadoPartida['propuestas'][number]) => boolean,
  eventos: Evento[],
): void {
  const retiradas = estado.propuestas.filter(sobra);
  estado.propuestas = estado.propuestas.filter((p) => !retiradas.includes(p));
  for (const propuesta of retiradas) eventos.push({ tipo: 'propuestaCaducada', propuesta });
}

function terminarPactos(
  estado: EstadoPartida,
  motivo: 'vencido' | 'disuelto',
  termina: (pacto: Pacto) => boolean,
  eventos: Evento[],
): void {
  const terminados = estado.pactos.filter(termina);
  estado.pactos = estado.pactos.filter((p) => !terminados.includes(p));
  for (const pacto of terminados) eventos.push({ tipo: 'pactoTerminado', pacto, motivo });
}

/** Se llama al acabar una ronda, antes de pasar a la siguiente. */
export function vencerPactos(estado: EstadoPartida, eventos: Evento[]): void {
  terminarPactos(estado, 'vencido', (p) => p.hastaRonda <= estado.ronda, eventos);
}

/** Tras una eliminación: quita lo que tenía ese jugador, o todo si quedan muy pocos. */
export function disolverPactos(estado: EstadoPartida, eventos: Evento[]): void {
  const permitidos = hayPactos(estado);
  terminarPactos(
    estado,
    'disuelto',
    (p) => !permitidos || p.jugadores.some((id) => jugadorDe(estado, id).eliminado),
    eventos,
  );
  retirarPropuestasImposibles(estado, eventos);
}

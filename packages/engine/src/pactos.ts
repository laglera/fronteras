import {
  BALANCE,
  type ErrorMotor,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Pacto,
  type Tablero,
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

const participa = (pacto: Pacto, jugadorId: JugadorId) => pacto.jugadores.includes(jugadorId);

const pactoDe = (tablero: Tablero, id: JugadorId) =>
  tablero.pactos.find((p) => participa(p, id));

/** Motivo por el que un pacto vigente impide el ataque, o null si no lo impide. */
export function bloqueoPorPacto(
  tablero: Tablero,
  atacante: JugadorId,
  defensor: JugadorId | null,
): ErrorMotor | null {
  if (defensor === null) return null;
  const pacto = pactoDe(tablero, atacante);
  if (!pacto || !participa(pacto, defensor)) return null;
  const { apodo } = jugadorDe(tablero, defensor);
  return error(
    'pactoVigente',
    `Tienes una alianza con ${apodo}. Para atacar, antes tienes que romperla.`,
  );
}

/** Con muy pocos jugadores activos no puede haber pactos. */
function hayPactos(tablero: Tablero): boolean {
  return tablero.jugadores.filter((j) => !j.eliminado).length > REGLAS.activosSinPactos;
}

/**
 * Motivo por el que `yo` no puede aliarse ahora con `otro`, o null si puede. Se comprueba
 * al proponer y al aceptar, y mira a las dos partes.
 */
export function errorDeFirma(
  tablero: Tablero,
  yo: JugadorId,
  otro: JugadorId,
): ErrorMotor | null {
  if (!hayPactos(tablero)) {
    return error('pactosNoDisponibles', 'Con dos jugadores no hay alianzas.');
  }
  if (yo === otro) return error('jugadorDesconocido', 'No puedes aliarte contigo.');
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
      `Has traicionado una alianza y no puedes firmar otra hasta que acabe la ronda ${miVeto}.`,
    );
  }
  const suVeto = vetadoHasta(otro);
  if (suVeto !== null) {
    return error(
      'pactosVetados',
      `${rival.apodo} ha traicionado una alianza y no puede firmar otra hasta que acabe la ronda ${suVeto}.`,
    );
  }

  // Cada jugador solo puede tener una alianza.
  const mio = pactoDe(tablero, yo);
  if (mio) {
    return participa(mio, otro)
      ? error('pactoDuplicado', `Ya tienes una alianza con ${rival.apodo}.`)
      : error('limitePactos', 'Ya tienes una alianza con otro jugador y solo puedes tener una.');
  }
  if (pactoDe(tablero, otro)) {
    return error('limitePactos', `${rival.apodo} ya tiene una alianza con otro jugador.`);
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
    (p) => errorDeFirma(estado, p.para, p.de) !== null,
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

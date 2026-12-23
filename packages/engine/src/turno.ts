import {
  BALANCE,
  VECINOS,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Tablero,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';
import { terminarPorRondas } from './final';
import { vencerPactos } from './pactos';
import { jugadorDe, recuento, territoriosDe } from './tablero';

/** Pasa a un territorio tropas de las recibidas en el turno. */
export function reforzar(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
  tropas: number,
  automatica: boolean,
  eventos: Evento[],
): void {
  jugadorDe(tablero, jugadorId).tropasNuevas -= tropas;
  tablero.territorios[territorio].tropas += tropas;
  eventos.push({ tipo: 'refuerzo', jugadorId, territorio, tropas, automatica });
}

/**
 * Al terminar el turno, las tropas sin reforzar van de una en una al territorio peor defendido de la
 * frontera: el que menos cuesta conquistar.
 */
export function reforzarSobrantes(tablero: Tablero, jugadorId: JugadorId, eventos: Evento[]): void {
  const { tropasNuevas } = jugadorDe(tablero, jugadorId);
  const propios = territoriosDe(tablero, jugadorId);
  const frontera = propios.filter(({ id }) =>
    VECINOS[id].some((vecino) => tablero.territorios[vecino].dueno !== jugadorId),
  );
  const candidatos = frontera.length > 0 ? frontera : propios;
  const reparto = new Map<Territorio, number>();
  const defensa = (t: Territorio) => t.tropas + (reparto.get(t) ?? 0);
  for (let i = 0; i < tropasNuevas; i++) {
    const [primero, ...resto] = candidatos;
    if (!primero) return;
    const debil = resto.reduce((a, b) => (defensa(b) < defensa(a) ? b : a), primero);
    reparto.set(debil, (reparto.get(debil) ?? 0) + 1);
  }
  for (const [{ id }, tropas] of reparto) {
    reforzar(tablero, jugadorId, id, tropas, true, eventos);
  }
}

/** Empieza el turno de `tablero.turno.jugadorId`: descansan sus tropas y recibe las nuevas. */
export function iniciarTurno(tablero: EstadoPartida, eventos: Evento[], extra = 0): void {
  const { jugadorId } = tablero.turno;
  for (const territorio of territoriosDe(tablero, jugadorId)) territorio.agotadas = 0;
  const { tropasPorTurno, tropasPorTerreno, continentes } = recuento(tablero, jugadorId);
  const tropas = tropasPorTurno + extra;
  jugadorDe(tablero, jugadorId).tropasNuevas = tropas;
  eventos.push({
    tipo: 'turnoIniciado',
    jugadorId,
    ronda: tablero.ronda,
    tropas,
    porTerreno: tropasPorTerreno,
    continentes,
  });
}

/** Tropas de más que recibe un asiento en la primera ronda. */
export function extraPrimerTurno(tablero: Tablero, asiento: number): number {
  const porAsiento = BALANCE.inicio.extraPrimerTurno[tablero.jugadores.length === 2 ? 2 : 4];
  return porAsiento[asiento] ?? 0;
}

/** Pasa al siguiente jugador que siga en la partida, o la cierra tras la última ronda. */
export function avanzarTurno(tablero: EstadoPartida, eventos: Evento[]): void {
  const { asiento } = jugadorDe(tablero, tablero.turno.jugadorId);
  const activos = tablero.jugadores.filter((j) => !j.eliminado);
  let siguiente = activos.find((j) => j.asiento > asiento);
  if (!siguiente) {
    if (tablero.ronda >= BALANCE.partida.rondas) {
      terminarPorRondas(tablero, eventos);
      return;
    }
    vencerPactos(tablero, eventos);
    tablero.ronda++;
    siguiente = activos[0];
  }
  if (!siguiente) throw new Error('No queda ningún jugador en la partida.');

  tablero.turno = { jugadorId: siguiente.id, numero: tablero.turno.numero + 1 };
  const extra = tablero.ronda === 1 ? extraPrimerTurno(tablero, siguiente.asiento) : 0;
  iniciarTurno(tablero, eventos, extra);
}

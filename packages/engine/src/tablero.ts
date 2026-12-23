import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  type EstadoPartida,
  type Jugador,
  type JugadorId,
  type Tablero,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';

/** Tropas que pueden mover o atacar: ni agotadas ni las que controlan a la población. */
export function tropasDisponibles({ id, tropas, agotadas }: Territorio): number {
  return Math.max(0, Math.min(tropas - agotadas, tropas - MAPA[id].poblacion));
}

/** Tropas que hay que enviar para vencer a las que defienden y controlar a la población. */
export function coste(tablero: Tablero, id: TerritorioId): number {
  return tablero.territorios[id].tropas + MAPA[id].poblacion;
}

export function buscarJugador(tablero: Tablero, id: JugadorId): Jugador | undefined {
  return tablero.jugadores.find((j) => j.id === id);
}

/** Para identificadores que ya se sabe que están en la partida. */
export function jugadorDe(tablero: Tablero, id: JugadorId): Jugador {
  const jugador = buscarJugador(tablero, id);
  if (!jugador) throw new Error(`El jugador ${id} no está en la partida.`);
  return jugador;
}

/** Siempre en el orden del mapa, para que los recorridos sean deterministas. */
export function territoriosDe(tablero: Tablero, id: JugadorId): Territorio[] {
  return TERRITORIO_IDS.map((t) => tablero.territorios[t]).filter((t) => t.dueno === id);
}

export interface Recuento {
  territorios: number;
  tropas: number;
  /** Las que recibe al empezar cada turno. */
  tropasPorTurno: number;
}

export function recuento(tablero: Tablero, id: JugadorId): Recuento {
  const propios = territoriosDe(tablero, id);
  const poblacion = propios.reduce((suma, t) => suma + MAPA[t.id].poblacion, 0);
  return {
    territorios: propios.length,
    tropas: propios.reduce((suma, t) => suma + t.tropas, 0),
    tropasPorTurno: Math.floor(poblacion / BALANCE.turno.poblacionPorTropa),
  };
}

export function clonarTablero(tablero: Tablero): Tablero {
  return {
    fase: tablero.fase,
    ronda: tablero.ronda,
    turno: { ...tablero.turno },
    jugadores: tablero.jugadores.map((j) => ({ ...j })),
    territorios: Object.fromEntries(
      TERRITORIO_IDS.map((id) => [id, { ...tablero.territorios[id] }]),
    ) as Tablero['territorios'],
    pactos: tablero.pactos.map((p) => ({ ...p })),
    resultado: tablero.resultado,
  };
}

/** Las reglas trabajan sobre esta copia y nunca sobre el estado recibido. */
export function clonarEstado(estado: EstadoPartida): EstadoPartida {
  return {
    ...clonarTablero(estado),
    semilla: estado.semilla,
    propuestas: estado.propuestas.map((p) => ({ ...p })),
    siguienteId: estado.siguienteId,
  };
}

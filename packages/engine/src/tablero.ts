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

type ConPoblacion = Pick<Territorio, 'poblacion'>;
type ConLealtad = Pick<Territorio, 'poblacion' | 'lealtad'>;

/** Tropas mínimas para controlar a la población. */
export function guarnicion({ poblacion }: ConPoblacion): number {
  return Math.max(1, Math.ceil(poblacion / BALANCE.poblacion.divisorGuarnicion));
}

export function milicia({ poblacion, lealtad }: ConLealtad): number {
  return Math.floor((poblacion * lealtad) / BALANCE.poblacion.divisorMilicia);
}

export function oroPorTurno({ poblacion, lealtad }: ConLealtad): number {
  return Math.floor((poblacion * lealtad) / BALANCE.poblacion.divisorOro);
}

export function comidaPorTurno(id: TerritorioId): number {
  return BALANCE.terreno[MAPA[id].terreno].comida;
}

export function limitarLealtad(lealtad: number): number {
  return Math.min(BALANCE.lealtad.maxima, Math.max(0, lealtad));
}

/** Tropas que pueden mover o atacar: ni agotadas ni la que debe quedarse. */
export function tropasDisponibles({ tropas, agotadas }: Territorio): number {
  return Math.max(0, Math.min(tropas - agotadas, tropas - BALANCE.combate.tropasMinimasEnOrigen));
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
  poblacion: number;
  puntos: number;
}

export function recuento(tablero: Tablero, id: JugadorId): Recuento {
  const propios = territoriosDe(tablero, id);
  const poblacion = propios.reduce((suma, t) => suma + t.poblacion, 0);
  const { puntosPorTerritorio, divisorPuntosPoblacion } = BALANCE.partida;
  return {
    territorios: propios.length,
    tropas: propios.reduce((suma, t) => suma + t.tropas, 0),
    poblacion,
    puntos: puntosPorTerritorio * propios.length + Math.floor(poblacion / divisorPuntosPoblacion),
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
    azar: estado.azar,
    propuestas: estado.propuestas.map((p) => ({ ...p })),
    siguienteId: estado.siguienteId,
  };
}

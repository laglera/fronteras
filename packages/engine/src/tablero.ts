import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_IDS,
  TERRITORIO_IDS,
  type ContinenteId,
  type EstadoPartida,
  type Jugador,
  type JugadorId,
  type Tablero,
  type Territorio,
  type TerritorioId,
  tropasQueDa,
} from '@fronteras/shared';

/** Tropas que pueden mover o atacar: ni agotadas ni las que se quedan siempre. */
export function tropasDisponibles({ tropas, agotadas }: Territorio): number {
  return Math.max(0, Math.min(tropas - agotadas, tropas - BALANCE.partida.guarnicion));
}

/** Tropas que hay que enviar para vencer a las que defienden y ocupar el territorio. */
export function coste(tablero: Tablero, id: TerritorioId): number {
  return tablero.territorios[id].tropas + BALANCE.partida.guarnicion;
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

/** Territorios que le faltan a un jugador para tener un continente entero. */
export const faltanPara = (tablero: Tablero, id: JugadorId, continente: ContinenteId) =>
  CONTINENTES[continente].territorios.filter((t) => tablero.territorios[t].dueno !== id);

export interface Recuento {
  territorios: number;
  tropas: number;
  /** Las que recibe al empezar cada turno, y de ellas las que dan los territorios. */
  tropasPorTurno: number;
  tropasPorTerritorios: number;
  /** Los que tiene enteros. */
  continentes: ContinenteId[];
}

export function recuento(tablero: Tablero, id: JugadorId): Recuento {
  const propios = territoriosDe(tablero, id);
  const tropasPorTerritorios = propios.reduce((suma, t) => suma + tropasQueDa(t.id), 0);
  const continentes = CONTINENTE_IDS.filter((c) => faltanPara(tablero, id, c).length === 0);
  return {
    territorios: propios.length,
    tropas: propios.reduce((suma, t) => suma + t.tropas, 0),
    tropasPorTurno: continentes.reduce(
      (suma, c) => suma + BALANCE.continentes[c],
      tropasPorTerritorios,
    ),
    tropasPorTerritorios,
    continentes,
  };
}

export function clonarTablero(tablero: Tablero): Tablero {
  return {
    fase: tablero.fase,
    ronda: tablero.ronda,
    turno: { ...tablero.turno },
    jugadores: tablero.jugadores.map((j) => ({ ...j, salida: { ...j.salida } })),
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
    reparto: estado.reparto,
    propuestas: estado.propuestas.map((p) => ({ ...p })),
    siguienteId: estado.siguienteId,
  };
}

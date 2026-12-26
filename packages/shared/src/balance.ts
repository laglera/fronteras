import { MAPA, type TerritorioId } from './mapa';

/**
 * Todos los números de las reglas. Ninguna regla debe llevar un número escrito a mano. El tamaño
 * de cada territorio está en `mapa.ts`, y los repartos del principio, en `repartos.ts`.
 */
export const BALANCE = {
  partida: {
    minJugadores: 2,
    maxJugadores: 4,
    rondas: 10,
    /** En las primeras no se puede atacar: nadie pierde territorios antes de su primer turno. */
    rondasSinAtaques: 1,
    /** Según cuántos empiezan la partida. */
    territoriosParaGanar: { 2: 24, 4: 18 },
    /** Tropas que se quedan siempre en cada territorio propio, también en el recién conquistado. */
    guarnicion: 3,
  },

  turno: {
    duracionMs: 90_000,
    /** Turnos seguidos sin actuar tras los que juega un bot por la persona. */
    turnosAusenteHastaBot: 2,
    /** Las que da cada territorio propio al empezar el turno. */
    tropasPorTamano: { grande: 2, pequeno: 1 },
  },

  /** Tropas de más al empezar el turno por tener el continente entero. */
  continentes: {
    norteamerica: 2,
    sudamerica: 2,
    europa: 2,
    africa: 3,
    asia: 3,
    oceania: 2,
  },

  inicio: {
    /** Tropas de cada territorio al empezar, según cuántos juegan. */
    tropas: { 2: 5, 4: 3 },
    /**
     * Tropas de más en el primer turno, por asiento: igualan la ventaja de atacar antes. Las que
     * igualan las zonas están en `repartos.ts`.
     */
    extraPrimerTurno: { 2: [0, 17], 4: [0, 4, 7, 9] },
  },

  pactos: {
    /** El pacto dura hasta el final de la ronda actual + este valor. */
    rondasExtra: 3,
    /** Cancelado con aviso, termina al final de la ronda actual + este valor. */
    rondasAviso: 1,
    rondasSinPactosPorTraicion: 2,
    /** Con este número de jugadores activos, o menos, no hay pactos. */
    activosSinPactos: 2,
  },
} as const;

/** Límites de salas, emparejamiento y conexión. No afectan a las reglas. */
export const LIMITES = {
  apodoMin: 2,
  apodoMax: 16,
  longitudCodigo: 6,
  esperaColaMs: 30_000,
  /** Desde que alguien pide la revancha hasta que empieza con quienes la hayan aceptado. */
  esperaRevanchaMs: 30_000,
  /** Pausa antes de cada acción de un bot, para que se pueda seguir lo que hace. */
  pausaBotMs: 1_200,
  bytesPorMensaje: 2_048,
  mensajesPorVentana: 30,
  ventanaMensajesMs: 10_000,
  /**
   * Partidas que puede crear una misma conexión, contando las aleatorias que empieza. Son muchas
   * porque quienes viven o estudian juntos comparten conexión.
   */
  partidasCreadas: { porConexion: 10, ventanaConexionMs: 600_000, porConexionAlDia: 40 },
  /**
   * Partidas que empiezan en un día en todo el juego. El plan gratuito permite guardar 100.000
   * filas diarias, y una partida de cuatro personas gasta unas 750 y como mucho 870.
   */
  partidasAlDia: 100,
  partidasALaVez: 30,
  /** Salas abiertas que aún no han empezado. */
  salasEnEspera: 50,
} as const;

/**
 * Cuántos deben jugar según los participantes reunidos: con 2 se juega a 2 y, si no, a 4. Los
 * puestos que faltan los ocupan bots.
 */
export function plazasNecesarias(participantes: number): 2 | 4 {
  return participantes === 2 ? 2 : 4;
}

/** Clave de los números que dependen de cuántos empezaron la partida. */
export const segunJugadores = (cuantos: number): 2 | 4 => (cuantos === 2 ? 2 : 4);

export const territoriosParaGanar = (cuantos: number): number =>
  BALANCE.partida.territoriosParaGanar[segunJugadores(cuantos)];

/** Tropas que da un territorio cada turno a quien lo tiene. */
export const tropasQueDa = (id: TerritorioId): number =>
  BALANCE.turno.tropasPorTamano[MAPA[id].tamano];

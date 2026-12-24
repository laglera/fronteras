/**
 * Todos los números de las reglas. Ninguna regla debe llevar un número escrito a mano. El terreno
 * de cada territorio está en `mapa.ts`.
 */
export const BALANCE = {
  partida: {
    minJugadores: 2,
    maxJugadores: 4,
    rondas: 10,
    territoriosParaGanar: 15,
    /** Tropas que se quedan siempre en cada territorio propio, también en el recién conquistado. */
    guarnicion: 1,
  },

  turno: {
    duracionMs: 90_000,
    /** Turnos seguidos sin actuar tras los que juega un bot por la persona. */
    turnosAusenteHastaBot: 2,
    /** Al empezar el turno se recibe 1 tropa por cada tantos puntos de terreno propio. */
    terrenoPorTropa: 4,
  },

  /** Tropas de más al empezar el turno por tener el continente entero. */
  continentes: {
    norteamerica: 2,
    sudamerica: 2,
    europa: 5,
    africa: 2,
    asia: 5,
    oceania: 1,
  },

  inicio: {
    /** Tropas de cada territorio propio al empezar. */
    propio: 5,
    /** Las de cada neutral = su terreno + este extra, que depende de cuántos juegan. */
    extraNeutral: { 2: 1, 4: 5 },
    /**
     * Tropas de más en el primer turno, por asiento. Igualan las opciones de todos y bastan para que
     * cualquiera pueda conquistar algo.
     */
    extraPrimerTurno: { 2: [1, 2], 4: [2, 4, 3, 3] },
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
  /** Pausa antes de cada acción de un bot, para que se pueda seguir lo que hace. */
  pausaBotMs: 1_200,
  bytesPorMensaje: 2_048,
  mensajesPorVentana: 30,
  ventanaMensajesMs: 10_000,
} as const;

/**
 * Cuántos deben jugar según los participantes reunidos: con 2 se juega a 2 y, si no, a 4. Los
 * puestos que faltan los ocupan bots.
 */
export function plazasNecesarias(participantes: number): 2 | 4 {
  return participantes === 2 ? 2 : 4;
}

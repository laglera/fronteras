/** Todos los números del juego. Ninguna regla debe llevar un número escrito a mano. */
export const BALANCE = {
  partida: {
    minJugadores: 2,
    maxJugadores: 4,
    rondas: 10,
    territoriosParaGanar: 15,
    puntosPorTerritorio: 3,
    /** Puntos por población: floor(población total / divisor). */
    divisorPuntosPoblacion: 3,
  },

  turno: {
    duracionMs: 60_000,
    /** Turnos seguidos sin actuar tras los que juega un bot por la persona. */
    turnosAusenteHastaBot: 2,
  },

  inicio: {
    tropasCapital: 8,
    tropasTerritorio: 3,
    lealtad: 80,
    oro: 10,
    comida: 10,
    /** Tropas de un neutral = guarnición + este extra. */
    extraTropasNeutral: 1,
    lealtadNeutral: 60,
    /** Solo con 2 jugadores: tropas extra en la capital del segundo. */
    extraCapitalSegundoDeDos: 3,
    /** Solo con 2 jugadores: rondas en las que el primero no puede atacar. */
    rondasSinAtaquePrimeroDeDos: 1,
  },

  terreno: {
    llanura: { defensa: 1, comida: 4 },
    costa: { defensa: 1, comida: 3 },
    bosque: { defensa: 1.15, comida: 2 },
    montana: { defensa: 1.3, comida: 1 },
  },

  poblacion: {
    /** guarnición = max(1, ceil(población / divisor)) */
    divisorGuarnicion: 4,
    /** milicia = floor(población × lealtad / divisor) */
    divisorMilicia: 400,
    /** oro = floor(población × lealtad / divisor) */
    divisorOro: 200,
    lealtadMinimaCrecer: 50,
    comidaPorCrecer: 1,
    crecimiento: 1,
  },

  lealtad: {
    maxima: 100,
    subidaConGuarnicion: 5,
    bajadaSinGuarnicion: 10,
    /** Con lealtad menor que este valor hay revuelta. */
    umbralRevuelta: 20,
    trasRevuelta: 60,
  },

  comida: {
    /** mantenimiento = ceil(tropas totales / divisor) */
    divisorMantenimiento: 2,
    lealtadPerdidaPorHambre: 10,
    /** tropas perdidas por territorio = max(1, floor(tropas / divisor)), si tiene más de 1 */
    divisorTropasHambre: 10,
  },

  reclutar: {
    oroPorTropa: 2,
    /** máximo por territorio y turno = floor(población / divisor) */
    divisorMaximo: 2,
    /** población gastada por compra = ceil(tropas / divisor) */
    divisorPoblacion: 3,
    poblacionMinima: 1,
  },

  fortificar: { oroPorNivel: 6, nivelMaximo: 2 },

  combate: {
    tropasMinimasEnOrigen: 1,
    multiplicadorSinSuministro: 0.7,
    azarMin: 0.85,
    azarMax: 1.15,
    defensaPorFortificacion: 0.2,
    defensaMinima: 1,
    /** Bajas del ganador: ceil(enviadas × factor × D / A). */
    bajasAtacanteVictoria: 0.7,
    /** Bajas del defensor que resiste: round(tropas × factor × A / D). */
    bajasDefensorVictoria: 0.7,
    /** Bajas del atacante derrotado: ceil(enviadas × factor). */
    bajasAtacanteDerrota: 0.6,
    lealtadTrasConquista: 40,
    poblacionTrasConquista: 0.9,
    fortificacionPerdidaTrasConquista: 1,
    lealtadPerdidaSinOcupacion: 20,
  },

  pactos: {
    /** El pacto dura hasta el final de la ronda actual + este valor. */
    rondasExtra: { noAgresion: 2, alianza: 3 },
    maximoPorTipo: 1,
    apoyoDefensivo: 0.25,
    /** Cancelado con aviso, termina al final de la ronda actual + este valor. */
    rondasAviso: 1,
    lealtadPerdidaPorTraicion: 25,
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

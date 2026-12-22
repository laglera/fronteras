import type { Accion, OperacionDiplomatica } from './acciones';
import type { ErrorMotor } from './errores';
import type { EstadoPartida, JugadorId, Prevision, Tablero, VistaPartida } from './estado';
import type { Evento } from './eventos';
import type { TerritorioId } from './mapa';

/*
 * Contrato de `@fronteras/engine`. Todas las funciones son puras: sin red, reloj ni `Math.random`,
 * y sin modificar lo que reciben.
 */

export interface ParticipanteInicial {
  id: JugadorId;
  apodo: string;
  esBot: boolean;
}

export interface OpcionesPartida {
  /** Entero de 32 bits sin signo. Lo genera el servidor. */
  semilla: number;
  /** 2 o 4, nunca 3. Los asientos se sortean con la semilla. */
  participantes: readonly ParticipanteInicial[];
}

export interface Exito {
  ok: true;
  estado: EstadoPartida;
  eventos: Evento[];
}

export interface Fallo {
  ok: false;
  error: ErrorMotor;
}

export type ResultadoMotor = Exito | Fallo;

export type Certeza = 'imposible' | 'posible' | 'segura';

export interface VistaPreviaCombate {
  enviadas: number;
  /** Rangos de A y D según el azar. */
  ataque: { min: number; max: number };
  defensa: { min: number; max: number };
  tropasDefensoras: number;
  milicia: number;
  apoyoAliado: number;
  defensaTerreno: number;
  defensaFortificacion: number;
  conSuministro: boolean;
  /** ¿Puede ganar la batalla? */
  victoria: Certeza;
  probabilidadVictoria: number;
  /** ¿Puede ganar y además controlar a la población? */
  ocupacion: Certeza;
  probabilidadOcupacion: number;
  guarnicionNecesaria: number;
  /** Supervivientes si gana; null si no puede ganar. */
  supervivientes: { min: number; max: number } | null;
  /** Menor número de tropas que asegura la ocupación, aunque no las tenga. */
  tropasParaOcupacionSegura: number;
}

/** `motivo` explica por qué la opción no está disponible; null si lo está. */
export interface OpcionesTerritorio {
  reclutar: { maximo: number; motivo: ErrorMotor | null };
  fortificar: { coste: number; motivo: ErrorMotor | null };
  mover: { maximo: number; destinos: TerritorioId[]; motivo: ErrorMotor | null };
  atacar: {
    maximo: number;
    /** Todos los vecinos no propios, también los que no se pueden atacar y por qué. */
    destinos: { territorio: TerritorioId; motivo: ErrorMotor | null }[];
    motivo: ErrorMotor | null;
  };
}

export interface Motor {
  /** Deja empezado el turno del primer jugador. */
  crearPartida(opciones: OpcionesPartida): Exito;

  /**
   * `terminarTurno` cierra el turno, avanza de ronda si toca y deja empezado el del siguiente
   * jugador. El servidor usa la misma acción cuando se agota el tiempo.
   */
  aplicarAccion(estado: EstadoPartida, jugadorId: JugadorId, accion: Accion): ResultadoMotor;

  aplicarDiplomacia(
    estado: EstadoPartida,
    jugadorId: JugadorId,
    operacion: OperacionDiplomatica,
  ): ResultadoMotor;

  /**
   * Motivo por el que `vista.yo` no puede hacer ahora la operación, o null si puede. Comparte la
   * validación con `aplicarDiplomacia`, para que la interfaz no ofrezca lo que se va a rechazar.
   */
  comprobarDiplomacia(vista: VistaPartida, operacion: OperacionDiplomatica): ErrorMotor | null;

  vistaPara(estado: EstadoPartida, jugadorId: JugadorId): VistaPartida;

  /** Quita los eventos privados que no son de este jugador. */
  eventosPara(eventos: readonly Evento[], jugadorId: JugadorId): Evento[];

  /**
   * Lo que pasará al empezar el próximo turno del jugador si el tablero sigue así. Acepta tableros
   * hipotéticos, por ejemplo con tropas aún sin reclutar.
   */
  prever(tablero: Tablero, jugadorId: JugadorId): Prevision;

  /** Usa las mismas fórmulas que el combate real. */
  vistaPreviaCombate(
    tablero: Tablero,
    jugadorId: JugadorId,
    ataque: { origen: TerritorioId; destino: TerritorioId; tropas: number },
  ): { ok: true; previa: VistaPreviaCombate } | Fallo;

  /** Qué puede hacer el jugador ahora mismo desde un territorio. */
  opcionesTerritorio(
    tablero: Tablero,
    jugadorId: JugadorId,
    territorio: TerritorioId,
  ): OpcionesTerritorio;

  /**
   * Siguiente acción del bot, que siempre es válida. Acaba devolviendo `terminarTurno`. Recibe
   * la vista para que no pueda usar información oculta.
   */
  elegirAccionBot(vista: VistaPartida): Accion;

  /**
   * Operación diplomática que quiere hacer el bot, siempre válida, o null si ninguna. El servidor
   * pregunta al empezar el turno del bot y cuando recibe una propuesta, y repite hasta recibir
   * null, así que nunca debe entrar en un bucle.
   */
  elegirDiplomaciaBot(vista: VistaPartida): OperacionDiplomatica | null;
}

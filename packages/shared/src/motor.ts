import type { Accion, OperacionDiplomatica } from './acciones';
import type { ErrorMotor } from './errores';
import type { EstadoPartida, JugadorId, Tablero, VistaPartida } from './estado';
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
  /** El que ya tenía en la sala. Los que no lo traen reciben los libres, por orden de turno. */
  color?: number | undefined;
}

export interface OpcionesPartida {
  /** Entero de 32 bits sin signo. Lo genera el servidor. */
  semilla: number;
  /** 2 o 4, nunca 3. El reparto, los asientos y las zonas se sortean con la semilla. */
  participantes: readonly ParticipanteInicial[];
  /** El `EstadoPartida.reparto` de la partida anterior de la sala: no se repite. */
  repartoAnterior?: number | undefined;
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

/** `motivo` explica por qué la opción no está disponible; null si lo está. */
export interface OpcionesTerritorio {
  reforzar: { maximo: number; motivo: ErrorMotor | null };
  mover: { maximo: number; destinos: TerritorioId[]; motivo: ErrorMotor | null };
  atacar: {
    maximo: number;
    /** Todos los vecinos no propios, también los que ahora no se pueden atacar y por qué. */
    destinos: { territorio: TerritorioId; coste: number; motivo: ErrorMotor | null }[];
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

  /** Tropas que hay que enviar para conquistar un territorio: las que lo defienden más las que se quedan. */
  coste(tablero: Tablero, territorio: TerritorioId): number;

  /** Qué puede hacer el jugador ahora mismo desde un territorio. */
  opcionesTerritorio(
    tablero: Tablero,
    jugadorId: JugadorId,
    territorio: TerritorioId,
  ): OpcionesTerritorio;

  /**
   * Siguiente acción del bot, que siempre es válida. Acaba devolviendo `terminarTurno`. Recibe
   * la vista para que no pueda usar información oculta, y la semilla de la partida para no jugar
   * siempre igual.
   */
  elegirAccionBot(vista: VistaPartida, semilla: number): Accion;

  /**
   * Operación diplomática que quiere hacer el bot, siempre válida, o null si ninguna. El servidor
   * pregunta al empezar el turno del bot y cuando recibe una propuesta, y repite hasta recibir
   * null, así que nunca debe entrar en un bucle.
   */
  elegirDiplomaciaBot(vista: VistaPartida, semilla: number): OperacionDiplomatica | null;
}

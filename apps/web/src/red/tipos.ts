import type {
  Accion,
  CodigoError,
  Evento,
  JugadorId,
  MensajeServidor,
  OperacionDiplomatica,
  TipoMensajeRapido,
  VistaPartida,
} from '@fronteras/shared';

export type Sala = Omit<Extract<MensajeServidor, { t: 'sala' }>, 't'>;

export interface EntradaCronica {
  id: number;
  evento: Evento;
}

export interface Aviso {
  /** Cambia con cada aviso, para volver a anunciarlo aunque el texto se repita. */
  id: number;
  codigo: CodigoError | null;
  mensaje: string;
}

export type Conexion = 'conectando' | 'conectado' | 'reconectando' | 'cerrado';

export interface EstadoCliente {
  conexion: Conexion;
  /** Intentos seguidos sin conseguir entrar. */
  fallos: number;
  jugadorId: JugadorId | null;
  sala: Sala | null;
  vista: VistaPartida | null;
  /** Cuántas partidas lleva la sala, con esta. Sube con cada revancha. */
  partida: number;
  version: number;
  finTurnoMs: number | null;
  /** Cuánto hay que sumar al reloj local para tener el del servidor. */
  desfaseMs: number;
  cronica: readonly EntradaCronica[];
  aviso: Aviso | null;
  /** No se puede entrar y no sirve de nada reintentarlo. */
  rechazo: Aviso | null;
  /** Acciones de turno propias que el servidor ya ha aplicado. */
  cumplidas: number;
  /** Envíos a la espera de respuesta. */
  pendiente: { accion: string | null; diplomacia: string | null; sala: boolean };
}

/** Lo que las pantallas necesitan de una partida, venga del servidor o de la demostración. */
export interface ClientePartida {
  suscribir(alCambiar: () => void): () => void;
  estado(): EstadoCliente;
  /** Las órdenes devuelven false si no se han podido enviar. */
  accion(accion: Accion): boolean;
  diplomacia(operacion: OperacionDiplomatica): boolean;
  mensajeRapido(tipo: TipoMensajeRapido, destino?: JugadorId): boolean;
  empezar(): boolean;
  anadirBot(): boolean;
  quitarBot(jugadorId: JugadorId): boolean;
  /** Recupera el control cuando juega un bot por esta persona. */
  volver(): boolean;
  /** Pide otra partida al acabar esta, o acepta la que ya ha pedido alguien. */
  revancha(): boolean;
  descartarAviso(): void;
}

export const ESTADO_INICIAL: EstadoCliente = {
  conexion: 'conectando',
  fallos: 0,
  jugadorId: null,
  sala: null,
  vista: null,
  partida: 0,
  version: 0,
  finTurnoMs: null,
  desfaseMs: 0,
  cronica: [],
  aviso: null,
  rechazo: null,
  cumplidas: 0,
  pendiente: { accion: null, diplomacia: null, sala: false },
};

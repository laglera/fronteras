import { z } from 'zod';
import { esquemaAccion, esquemaOperacion } from './acciones';
import { LIMITES } from './balance';
import { esquemaCodigoError } from './errores';
import { esquemaJugadorId, esquemaVista } from './estado';
import { esquemaEvento, esquemaTipoMensajeRapido } from './eventos';

/*
 * Todos los mensajes son JSON y se distinguen por el campo `t`. El campo `tipo` queda para lo que
 * va dentro (acciones, eventos, mensajes rápidos).
 */

const natural = z.number().int().nonnegative();

/** Sin I, L, O, 0 ni 1, que se confunden al leerlos. */
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const esquemaCodigo = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ALFABETO_CODIGO}]{${LIMITES.longitudCodigo}}$`));

export const esquemaApodo = z
  .string()
  .trim()
  .min(LIMITES.apodoMin)
  .max(LIMITES.apodoMax)
  .regex(/^[^\p{C}]+$/u, 'El apodo tiene caracteres no permitidos.');

/** Secreto que permite volver a entrar. Nunca va en enlaces, vistas ni registros. */
export const esquemaToken = z.string().regex(/^[A-Za-z0-9_-]{32,64}$/);

/** Lo genera el cliente, uno distinto por cada intento nuevo. */
export const esquemaIdAccion = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/);

export const RUTAS = {
  /** POST, sin cuerpo → `RespuestaCrear` */
  crearPartida: '/api/partidas',
  /** WebSocket de una partida. El primer mensaje debe ser `unirse`. */
  socketPartida: (codigo: string) => `/api/partidas/${codigo}/ws`,
  /** WebSocket de la cola aleatoria. El primer mensaje debe ser `unirse`, sin token. */
  socketCola: '/api/cola/ws',
  /** Página de la web que se comparte con los amigos. */
  enlacePartida: (codigo: string) => `/p/${codigo}`,
} as const;

/** Latido: el cliente manda `ping` como texto suelto y el servidor responde `pong`. */
export const LATIDO = { ping: 'ping', pong: 'pong' } as const;

/**
 * Código con el que el cliente cierra el WebSocket al salir de la pantalla de la partida. Con otro
 * es un corte o una recarga, y puede volver enseguida.
 */
export const CIERRE_AL_SALIR = 4000;

export const esquemaRespuestaCrear = z.strictObject({ codigo: esquemaCodigo });
export type RespuestaCrear = z.infer<typeof esquemaRespuestaCrear>;

export const esquemaRespuestaError = z.strictObject({
  codigo: esquemaCodigoError,
  mensaje: z.string(),
});
export type RespuestaError = z.infer<typeof esquemaRespuestaError>;

// ---------- Cliente → servidor ----------

export const esquemaMensajeCliente = z.discriminatedUnion('t', [
  /** Con token se recupera el sitio; sin token se ocupa uno nuevo. */
  z.strictObject({
    t: z.literal('unirse'),
    apodo: esquemaApodo,
    token: esquemaToken.optional(),
  }),
  /** Solo el anfitrión. Con 3 participantes, el servidor añade un bot. */
  z.strictObject({ t: z.literal('empezar') }),
  /** Solo el anfitrión, antes de empezar. */
  z.strictObject({ t: z.literal('anadirBot') }),
  /** Solo el anfitrión, antes de empezar. */
  z.strictObject({ t: z.literal('quitarBot'), jugadorId: esquemaJugadorId }),
  /**
   * Recupera el control cuando un bot juega por esta persona. También lo recupera al volver a
   * entrar o al mandar una acción u operación.
   */
  z.strictObject({ t: z.literal('volver') }),
  z.strictObject({
    t: z.literal('accion'),
    idAccion: esquemaIdAccion,
    versionEstado: z.number().int().nonnegative(),
    accion: esquemaAccion,
  }),
  /**
   * Sin versión: puede llegar fuera del turno propio. `partida` es la de la vista en la que se
   * decidió: si ya ha empezado la revancha, no se aplica.
   */
  z.strictObject({
    t: z.literal('diplomacia'),
    partida: natural,
    idAccion: esquemaIdAccion,
    operacion: esquemaOperacion,
  }),
  z.strictObject({
    t: z.literal('mensajeRapido'),
    partida: natural,
    tipo: esquemaTipoMensajeRapido,
    destino: esquemaJugadorId.optional(),
  }),
  /** Al terminar una partida, pide otra en la misma sala o acepta la que ya se ha pedido. */
  z.strictObject({ t: z.literal('revancha'), partida: natural }),
]);
export type MensajeCliente = z.infer<typeof esquemaMensajeCliente>;

// ---------- Servidor → cliente ----------

export const esquemaParticipante = z.strictObject({
  id: esquemaJugadorId,
  apodo: z.string(),
  esBot: z.boolean(),
  conectado: z.boolean(),
  /** Es una persona ausente y ahora juega un bot por ella. */
  sustituidoPorBot: z.boolean(),
});
export type Participante = z.infer<typeof esquemaParticipante>;

export const esquemaMensajeServidor = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('bienvenida'),
    jugadorId: esquemaJugadorId,
    token: esquemaToken,
  }),
  /** Se envía al entrar y cada vez que cambia algo, también durante la partida. */
  z.strictObject({
    t: z.literal('sala'),
    codigo: esquemaCodigo,
    tipo: z.enum(['privada', 'aleatoria']),
    fase: z.enum(['esperando', 'enCurso', 'terminada']),
    anfitrion: esquemaJugadorId,
    participantes: z.array(esquemaParticipante).max(4),
    /** Desde que alguien la pide hasta que empieza. Los bots aceptan siempre: no se cuentan. */
    revancha: z
      .strictObject({
        aceptan: z.array(esquemaJugadorId),
        /** A esta hora empieza con quienes hayan aceptado (epoch, reloj del servidor). */
        limiteMs: z.number(),
      })
      .nullable(),
  }),
  /**
   * Sustituye por completo a la vista anterior.
   *
   * `version` sube con cada acción de turno y con cada pacto firmado, cancelado o traicionado.
   * Proponer y rechazar no la suben, para no invalidar la acción de quien está jugando.
   */
  z.strictObject({
    t: z.literal('vista'),
    /** Cuántas partidas lleva la sala, con esta. Al cambiar, lo anterior ya no vale. */
    partida: natural,
    version: z.number().int().nonnegative(),
    vista: esquemaVista,
    /** Hora límite del turno (epoch, reloj del servidor). null si la partida ha terminado. */
    finTurnoMs: z.number().nullable(),
    /** Hora del servidor al enviar, para corregir la diferencia con el reloj del cliente. */
    ahoraMs: z.number(),
    /** Solo para el autor de la acción u operación que ha causado esta vista. */
    idAccion: esquemaIdAccion.optional(),
  }),
  /** Llega siempre antes que la `vista` con la misma versión. */
  z.strictObject({
    t: z.literal('eventos'),
    partida: natural,
    version: z.number().int().nonnegative(),
    eventos: z.array(esquemaEvento),
  }),
  z.strictObject({
    t: z.literal('error'),
    idAccion: esquemaIdAccion.optional(),
    codigo: esquemaCodigoError,
    mensaje: z.string(),
  }),
]);
export type MensajeServidor = z.infer<typeof esquemaMensajeServidor>;

/** Mensajes del WebSocket de la cola aleatoria. */
export const esquemaMensajeCola = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('cola'),
    personas: z.number().int().min(1),
    empiezaMs: z.number(),
    ahoraMs: z.number(),
  }),
  /** El cliente guarda el token, cierra este WebSocket y entra en la partida con `unirse`. */
  z.strictObject({
    t: z.literal('emparejado'),
    codigo: esquemaCodigo,
    jugadorId: esquemaJugadorId,
    token: esquemaToken,
  }),
  z.strictObject({
    t: z.literal('error'),
    codigo: esquemaCodigoError,
    mensaje: z.string(),
  }),
]);
export type MensajeCola = z.infer<typeof esquemaMensajeCola>;

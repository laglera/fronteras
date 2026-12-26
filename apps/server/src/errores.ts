import {
  MENSAJE_SIN_PLAZAS_HOY,
  type CodigoError,
  type MensajeServidor,
  type RespuestaError,
} from '@fronteras/shared';

/** Rechazo previsto: su código y su mensaje se envían tal cual al cliente. */
export class Rechazo extends Error {
  constructor(
    readonly codigo: CodigoError,
    mensaje: string,
    /** No tiene sentido seguir con esta conexión: se cierra después de avisar. */
    readonly cerrar = false,
  ) {
    super(mensaje);
  }
}

export const salaInexistente = () =>
  new Rechazo('salaInexistente', 'No existe ninguna partida con ese código.', true);

export const sinPlazasHoy = () => new Rechazo('sinPlazasHoy', MENSAJE_SIN_PLAZAS_HOY, true);

export const MENSAJE_ERROR_INTERNO = 'Ha fallado algo en el servidor. Inténtalo de nuevo.';

/** Lo que se responde a un error: su motivo si está previsto o si se ha agotado el plan gratuito. */
export function comoRechazo(error: unknown): Rechazo | null {
  if (error instanceof Rechazo) return error;
  const agotado = error instanceof Error && /free tier/i.test(error.message);
  return agotado ? sinPlazasHoy() : null;
}

/** Cierre por incumplir una condición de la sala o los límites de la conexión. */
export const CIERRE_RECHAZO = 1008;

export function respuestaError(estado: number, codigo: CodigoError, mensaje: string): Response {
  return Response.json({ codigo, mensaje } satisfies RespuestaError, { status: estado });
}

/**
 * Los navegadores no dejan leer la respuesta de un WebSocket rechazado, así que se acepta, se
 * envía el motivo y se cierra.
 */
export function socketRechazado({ codigo, message }: Rechazo): Response {
  const { 0: cliente, 1: servidor } = new WebSocketPair();
  servidor.accept();
  servidor.send(JSON.stringify({ t: 'error', codigo, mensaje: message } satisfies MensajeServidor));
  servidor.close(CIERRE_RECHAZO, codigo);
  return new Response(null, { status: 101, webSocket: cliente });
}

/** Los registros llevan solo el error, nunca el mensaje recibido ni datos de la sala. */
export function registrarError(donde: string, error: unknown): void {
  console.error(donde, error instanceof Error ? (error.stack ?? error.message) : 'desconocido');
}

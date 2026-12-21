import { LIMITES, type MensajeCola, type MensajeServidor } from '@fronteras/shared';
import { Rechazo } from './errores';

/** Mensajes recibidos de una conexión en la ventana de tiempo actual. */
export interface Ventana {
  inicioVentanaMs: number;
  mensajes: number;
}

/** A partir de este múltiplo del límite de mensajes, la conexión se cierra. */
const FACTOR_CIERRE = 2;

const codificador = new TextEncoder();

export const nuevaVentana = (): Ventana => ({ inicioVentanaMs: Date.now(), mensajes: 0 });

/** Quien llama debe guardar la ventana antes de comprobar el límite con `exigirFrecuencia`. */
export function contarMensaje<T extends Ventana>(conexion: T): T {
  const ahora = Date.now();
  return ahora - conexion.inicioVentanaMs >= LIMITES.ventanaMensajesMs
    ? { ...conexion, inicioVentanaMs: ahora, mensajes: 1 }
    : { ...conexion, mensajes: conexion.mensajes + 1 };
}

export function exigirFrecuencia({ mensajes }: Ventana): void {
  if (mensajes > LIMITES.mensajesPorVentana) {
    throw new Rechazo(
      'demasiadosMensajes',
      'Vas demasiado rápido. Espera unos segundos.',
      mensajes > LIMITES.mensajesPorVentana * FACTOR_CIERRE,
    );
  }
}

export function leerJson(texto: string | ArrayBuffer): unknown {
  const bytes =
    typeof texto !== 'string'
      ? texto.byteLength
      : texto.length > LIMITES.bytesPorMensaje
        ? texto.length
        : codificador.encode(texto).length;
  if (bytes > LIMITES.bytesPorMensaje) {
    throw new Rechazo('mensajeDemasiadoGrande', 'El mensaje es demasiado grande.');
  }
  try {
    if (typeof texto === 'string') return JSON.parse(texto);
  } catch {
    // Se responde igual que a los mensajes binarios.
  }
  throw new Rechazo('mensajeInvalido', 'Mensaje no válido.');
}

export function enviar(ws: WebSocket, mensaje: MensajeServidor | MensajeCola): void {
  const texto = JSON.stringify(mensaje);
  try {
    ws.send(texto);
  } catch {
    // Se ha cerrado mientras tanto. No debe impedir que el resto reciba lo suyo.
  }
}

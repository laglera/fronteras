import { RUTAS, type Accion, type OperacionDiplomatica } from '@fronteras/shared';
import { randomBytes } from 'node:crypto';
import { Buzon } from './buzon';
import { URL_SOCKET } from './entorno';

export const nuevoId = () => randomBytes(12).toString('hex');

/** Un jugador sin página, que puede enviar al servidor cualquier cosa. */
export class Conexion extends Buzon {
  #socket!: WebSocket;
  cerrada = false;

  static async abrir(nombre: string, codigo: string): Promise<Conexion> {
    const conexion = new Conexion(nombre);
    const socket = new WebSocket(`${URL_SOCKET}${RUTAS.socketPartida(codigo)}`);
    conexion.#socket = socket;
    socket.addEventListener('message', ({ data }) => conexion.recibir(String(data)));
    socket.addEventListener('close', () => (conexion.cerrada = true));
    await new Promise<void>((resolver, rechazar) => {
      socket.addEventListener('open', () => resolver());
      socket.addEventListener('error', () => rechazar(new Error('No se ha podido conectar.')));
    });
    return conexion;
  }

  /** Abre la conexión y ocupa un sitio, o recupera el del token. */
  static async entrar(nombre: string, codigo: string, token?: string): Promise<Conexion> {
    const conexion = await Conexion.abrir(nombre, codigo);
    conexion.enviar({ t: 'unirse', apodo: nombre, ...(token && { token }) });
    await conexion.esperar('entrar', () => conexion.jugadorId !== null);
    return conexion;
  }

  enviar(mensaje: unknown): void {
    this.enviarTexto(JSON.stringify(mensaje));
  }

  enviarTexto(texto: string | Uint8Array<ArrayBuffer>): void {
    this.#socket.send(texto);
  }

  accion(accion: Accion, { id = nuevoId(), version = this.version } = {}): string {
    this.enviar({ t: 'accion', idAccion: id, versionEstado: version, accion });
    return id;
  }

  diplomacia(operacion: OperacionDiplomatica, id = nuevoId()): string {
    this.enviar({ t: 'diplomacia', partida: this.partida, idAccion: id, operacion });
    return id;
  }

  /** Envía algo que debe rechazarse y devuelve el código del error. */
  async rechazo(enviar: () => void): Promise<string> {
    const desde = this.mensajes.length;
    enviar();
    return (await this.esperarMensaje('error', desde)).codigo;
  }

  cerrar(): void {
    this.#socket.close();
  }
}

/** Crea una sala privada sin pasar por la web. */
export async function crearSala(): Promise<string> {
  const respuesta = await fetch(`${URL_SOCKET.replace('ws', 'http')}${RUTAS.crearPartida}`, {
    method: 'POST',
  });
  return ((await respuesta.json()) as { codigo: string }).codigo;
}

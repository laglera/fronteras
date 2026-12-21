import type { MensajeCliente, MensajeServidor } from '@fronteras/shared';
import type { SocketMinimo } from '../src/red/cliente';

export const TOKEN = 'a'.repeat(40);
export const CODIGO = 'ABC234';

/** WebSocket de mentira: la prueba hace de servidor. */
export class SocketFalso implements SocketMinimo {
  static todos: SocketFalso[] = [];
  static get ultimo(): SocketFalso {
    return SocketFalso.todos.at(-1)!;
  }

  readonly url: string;
  readyState: 0 | 1 | 2 | 3 = 0;
  crudos: string[] = [];
  onopen: WebSocket['onopen'] = null;
  onmessage: WebSocket['onmessage'] = null;
  onclose: WebSocket['onclose'] = null;
  onerror: WebSocket['onerror'] = null;

  constructor(url: string) {
    this.url = url;
    SocketFalso.todos.push(this);
  }

  send(datos: string) {
    this.crudos.push(datos);
  }
  close() {
    this.readyState = 3;
  }

  get enviados(): MensajeCliente[] {
    return this.crudos.filter((c) => c.startsWith('{')).map((c) => JSON.parse(c) as MensajeCliente);
  }
  abrir() {
    this.readyState = 1;
    this.onopen?.call(this as never, new Event('open'));
  }
  recibir(mensaje: MensajeServidor | string) {
    const data = typeof mensaje === 'string' ? mensaje : JSON.stringify(mensaje);
    this.onmessage?.call(this as never, new MessageEvent('message', { data }));
  }
  caer() {
    this.readyState = 3;
    this.onclose?.call(this as never, new CloseEvent('close'));
  }
  entrar() {
    this.abrir();
    this.recibir({ t: 'bienvenida', jugadorId: 'j1', token: TOKEN });
  }
}

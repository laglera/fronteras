import { motor } from '@fronteras/engine';
import type { EstadoPartida, MensajeCliente, MensajeServidor, Participante } from '@fronteras/shared';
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

const participante = (id: string, apodo: string): Participante => ({
  id,
  apodo,
  esBot: false,
  conectado: true,
  sustituidoPorBot: false,
});

/**
 * Hace de servidor al otro lado de `SocketFalso`, con las reglas de verdad: rechaza versiones
 * antiguas y no cumple dos veces el mismo identificador.
 */
export class ServidorFalso {
  partida: EstadoPartida;
  finTurnoMs: number;
  /** Dónde se han puesto tropas nuevas y cuántas, en orden. */
  refuerzos: string[] = [];
  relevado = false;
  #version = 1;
  readonly #cumplidas = new Set<string>();
  readonly #atendidos = new WeakMap<SocketFalso, number>();

  constructor(partida: EstadoPartida, duracionMs = 90_000) {
    this.partida = structuredClone(partida);
    this.finTurnoMs = Date.now() + duracionMs;
  }

  entrar(socket = SocketFalso.ultimo) {
    socket.entrar();
    // «unirse». Después puede venir ya una orden pendiente.
    this.#atendidos.set(socket, 1);
    this.enviarSala();
    this.enviarVista();
  }

  enviarSala() {
    SocketFalso.ultimo.recibir({
      t: 'sala',
      codigo: CODIGO,
      tipo: 'privada',
      fase: 'enCurso',
      anfitrion: 'j1',
      participantes: this.partida.jugadores.map((j) => ({
        ...participante(j.id, j.apodo),
        sustituidoPorBot: j.id === 'j1' && this.relevado,
      })),
      revancha: null,
    });
  }

  enviarVista(idAccion?: string) {
    SocketFalso.ultimo.recibir({
      t: 'vista',
      partida: 1,
      version: this.#version,
      vista: motor.vistaPara(this.partida, 'j1'),
      finTurnoMs: this.finTurnoMs,
      ahoraMs: Date.now(),
      ...(idAccion && { idAccion }),
    });
  }

  /** Algo cambia en la partida sin que lo haya pedido esta pestaña. */
  cambiar(cambio: (partida: EstadoPartida) => void) {
    cambio(this.partida);
    this.#version++;
  }

  /** Atiende la siguiente orden. Con `callado`, la cumple, pero la respuesta se pierde. */
  atender({ callado = false } = {}): boolean {
    const socket = SocketFalso.ultimo;
    const n = this.#atendidos.get(socket) ?? 0;
    const m = socket.enviados[n];
    if (!m) return false;
    this.#atendidos.set(socket, n + 1);
    if (m.t !== 'accion') return true;
    const { idAccion } = m;
    if (!this.#cumplidas.has(idAccion)) {
      if (m.versionEstado !== this.#version) {
        socket.recibir({ t: 'error', idAccion, codigo: 'versionAntigua', mensaje: 'Ha cambiado.' });
        this.enviarVista();
        return true;
      }
      const r = motor.aplicarAccion(this.partida, 'j1', m.accion);
      if (!r.ok) {
        socket.recibir({ t: 'error', idAccion, ...r.error });
        return true;
      }
      this.partida = r.estado;
      this.#version++;
      this.#cumplidas.add(idAccion);
      if (m.accion.tipo === 'reforzar')
        this.refuerzos.push(`${m.accion.territorio} ${m.accion.tropas}`);
    }
    if (!callado) this.enviarVista(idAccion);
    return true;
  }
}

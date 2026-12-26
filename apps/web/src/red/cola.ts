import {
  esquemaMensajeCola,
  LATIDO,
  MENSAJE_SIN_PLAZAS_HOY,
  RUTAS,
  type MensajeCliente,
  type MensajeCola,
} from '@fronteras/shared';
import { guardarToken } from './almacen';
import { planAgotado } from './api';
import { TIEMPOS, urlSocket, type SocketMinimo } from './cliente';

export type EstadoCola =
  | { fase: 'conectando' | 'reconectando' }
  | { fase: 'esperando'; personas: number; empiezaMs: number; desfaseMs: number }
  | { fase: 'emparejado'; codigo: string }
  | { fase: 'fallo'; mensaje: string };

/** Lo que la pantalla de espera necesita; la demostración lo sustituye. */
export interface ClienteCola {
  suscribir: (alCambiar: () => void) => () => void;
  estado: () => EstadoCola;
  iniciar: () => void;
  detener: () => void;
}

interface Opciones {
  apodo: string;
  crearSocket?: (url: string) => SocketMinimo;
}

/** Espera en la cola de partidas aleatorias. Cada intento usa una conexión nueva. */
export class ColaWebSocket implements ClienteCola {
  #estado: EstadoCola = { fase: 'conectando' };
  readonly #oyentes = new Set<() => void>();
  readonly #opciones: Opciones;
  #socket: SocketMinimo | null = null;
  #fallos = 0;
  #sinAbrir = 0;
  #reintento: ReturnType<typeof setTimeout> | undefined;
  #latido: ReturnType<typeof setTimeout> | undefined;
  #silencio: ReturnType<typeof setTimeout> | undefined;

  constructor(opciones: Opciones) {
    this.#opciones = opciones;
  }

  suscribir = (alCambiar: () => void) => {
    this.#oyentes.add(alCambiar);
    return () => void this.#oyentes.delete(alCambiar);
  };
  estado = () => this.#estado;

  iniciar = () => {
    this.detener();
    this.#fallos = 0;
    this.#sinAbrir = 0;
    this.#cambiar({ fase: 'conectando' });
    this.#conectar();
  };

  /** Cerrar la conexión es lo que saca de la cola. */
  detener = () => {
    clearTimeout(this.#reintento);
    clearTimeout(this.#latido);
    clearTimeout(this.#silencio);
    const socket = this.#socket;
    this.#socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
  };

  #conectar(): void {
    const crear = this.#opciones.crearSocket ?? ((url: string) => new WebSocket(url));
    const socket = crear(urlSocket(RUTAS.socketCola));
    this.#socket = socket;
    this.#sinAbrir++;
    socket.onopen = () => {
      this.#sinAbrir = 0;
      const unirse: MensajeCliente = { t: 'unirse', apodo: this.#opciones.apodo };
      socket.send(JSON.stringify(unirse));
      this.#programarLatido();
    };
    socket.onmessage = ({ data }) => this.#recibir(data);
    socket.onclose = () => this.#perderConexion();
  }

  #perderConexion(): void {
    this.detener();
    this.#fallos++;
    this.#cambiar({ fase: 'reconectando' });
    const espera = Math.min(
      TIEMPOS.esperaMaximaMs,
      TIEMPOS.esperaMinimaMs * 2 ** (this.#fallos - 1),
    );
    this.#reintento = setTimeout(() => this.#conectar(), espera);
    if (this.#sinAbrir >= TIEMPOS.intentosSinAbrir) void this.#mirarPlan();
  }

  async #mirarPlan(): Promise<void> {
    if (!(await planAgotado()) || this.#estado.fase !== 'reconectando') return;
    this.detener();
    this.#cambiar({ fase: 'fallo', mensaje: MENSAJE_SIN_PLAZAS_HOY });
  }

  #programarLatido(): void {
    clearTimeout(this.#silencio);
    clearTimeout(this.#latido);
    this.#latido = setTimeout(() => {
      this.#socket?.send(LATIDO.ping);
      this.#silencio = setTimeout(() => this.#perderConexion(), TIEMPOS.silencioMs);
    }, TIEMPOS.latidoMs);
  }

  #recibir(datos: unknown): void {
    this.#programarLatido();
    if (typeof datos !== 'string' || datos === LATIDO.pong) return;
    let json: unknown = null;
    try {
      json = JSON.parse(datos);
    } catch {
      // Se trata abajo como cualquier otro mensaje que no se entiende.
    }
    const mensaje = esquemaMensajeCola.safeParse(json);
    if (mensaje.success) this.#atender(mensaje.data);
  }

  #atender(mensaje: MensajeCola): void {
    switch (mensaje.t) {
      case 'cola':
        this.#fallos = 0;
        this.#cambiar({
          fase: 'esperando',
          personas: mensaje.personas,
          empiezaMs: mensaje.empiezaMs,
          desfaseMs: mensaje.ahoraMs - Date.now(),
        });
        return;
      case 'emparejado':
        guardarToken(mensaje.codigo, mensaje.token);
        this.detener();
        this.#cambiar({ fase: 'emparejado', codigo: mensaje.codigo });
        return;
      case 'error':
        this.detener();
        this.#cambiar({ fase: 'fallo', mensaje: mensaje.mensaje });
        return;
    }
  }

  #cambiar(estado: EstadoCola): void {
    this.#estado = estado;
    for (const avisar of this.#oyentes) avisar();
  }
}

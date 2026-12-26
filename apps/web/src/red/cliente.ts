import {
  CIERRE_AL_SALIR,
  esquemaMensajeServidor,
  LATIDO,
  MENSAJE_SIN_PLAZAS_HOY,
  RUTAS,
  type Accion,
  type CodigoError,
  type JugadorId,
  type MensajeCliente,
  type MensajeServidor,
  type OperacionDiplomatica,
  type TipoMensajeRapido,
} from '@fronteras/shared';
import { guardarToken, leerToken, olvidarToken } from './almacen';
import { planAgotado } from './api';
import { ESTADO_INICIAL, type ClientePartida, type EstadoCliente } from './tipos';

export const TIEMPOS = {
  esperaMinimaMs: 1_000,
  esperaMaximaMs: 15_000,
  latidoMs: 20_000,
  /** Sin ninguna noticia del servidor tras un latido, se da la conexión por perdida. */
  silencioMs: 8_000,
  /** Sin respuesta a una orden, se vuelve a conectar para saber si se ha cumplido. */
  respuestaMs: 8_000,
  /** Pausa entre mensajes rápidos. */
  pausaMensajesMs: 1_500,
  /** Intentos seguidos sin llegar a abrir la conexión tras los que se mira si queda plan. */
  intentosSinAbrir: 2,
} as const;

const MAXIMO_CRONICA = 300;

/** Antes de entrar, estos errores no se arreglan reintentando. */
const RECHAZOS: ReadonlySet<CodigoError> = new Set<CodigoError>([
  'mensajeInvalido',
  'salaInexistente',
  'salaLlena',
  'partidaEmpezada',
  'tokenInvalido',
  'noEncontrado',
  'sinPlazasHoy',
]);

/** La parte de WebSocket que se usa; permite sustituirlo en las pruebas. */
export type SocketMinimo = Pick<
  WebSocket,
  'send' | 'close' | 'readyState' | 'onopen' | 'onmessage' | 'onclose' | 'onerror'
>;

export interface OpcionesCliente {
  codigo: string;
  apodo: string;
  crearSocket?: (url: string) => SocketMinimo;
}

/**
 * Órdenes que siguen valiendo igual aunque la partida haya cambiado mientras viajaban: si el
 * servidor las rechaza por eso, se repiten contra la situación nueva. Un ataque o un movimiento
 * no, porque su resultado puede ser otro.
 */
const REPETIBLES: ReadonlySet<Accion['tipo']> = new Set<Accion['tipo']>([
  'reforzar',
  'terminarTurno',
]);
const MAXIMO_REPETICIONES = 5;

/** Acción de turno que aún no se sabe si se ha cumplido. */
interface Orden {
  mensaje: Extract<MensajeCliente, { t: 'accion' }>;
  /** Turno en el que se dio. No se repite en otro. */
  turno: number;
  repeticiones: number;
  /** Rechazada por una versión antigua, a la espera de la vista nueva. */
  porRepetir: boolean;
}

type Temporizador = ReturnType<typeof setTimeout> | undefined;

export function nuevoIdAccion(): string {
  // randomUUID solo existe en contextos seguros; esto funciona también al probar por la red local.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function urlSocket(ruta: string): string {
  const url = new URL(ruta, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export class ClienteWebSocket implements ClientePartida {
  #estado: EstadoCliente = ESTADO_INICIAL;
  readonly #oyentes = new Set<() => void>();
  readonly #opciones: OpcionesCliente;
  #socket: SocketMinimo | null = null;
  #dentro = false;
  #sinAbrir = 0;
  #detenido = true;
  #siguienteId = 1;
  #ultimoMensajeRapido = -Infinity;
  #orden: Orden | null = null;
  #reintento: Temporizador;
  #latido: Temporizador;
  #silencio: Temporizador;
  readonly #esperas: { accion: Temporizador; diplomacia: Temporizador; sala: Temporizador } = {
    accion: undefined,
    diplomacia: undefined,
    sala: undefined,
  };

  constructor(opciones: OpcionesCliente) {
    this.#opciones = opciones;
  }

  suscribir = (alCambiar: () => void) => {
    this.#oyentes.add(alCambiar);
    return () => void this.#oyentes.delete(alCambiar);
  };

  estado = () => this.#estado;

  iniciar(): void {
    if (!this.#detenido) return;
    this.#detenido = false;
    window.addEventListener('online', this.#reintentarYa);
    window.addEventListener('offline', this.#alQuedarSinRed);
    document.addEventListener('visibilitychange', this.#alVolver);
    this.#conectar();
  }

  detener(): void {
    this.#detenido = true;
    window.removeEventListener('online', this.#reintentarYa);
    window.removeEventListener('offline', this.#alQuedarSinRed);
    document.removeEventListener('visibilitychange', this.#alVolver);
    clearTimeout(this.#reintento);
    this.#soltarSocket(CIERRE_AL_SALIR);
    this.#liberar('accion', 'diplomacia', 'sala');
    this.#cambiar({ conexion: 'cerrado' });
  }

  // ---------- Órdenes ----------

  accion = (accion: Accion): boolean => {
    const { vista, version, pendiente } = this.#estado;
    if (!vista || pendiente.accion) return false;
    const mensaje = { t: 'accion', idAccion: nuevoIdAccion(), versionEstado: version, accion } as const;
    return this.#mandarOrden({
      mensaje,
      turno: vista.turno.numero,
      repeticiones: 0,
      porRepetir: false,
    });
  };

  #mandarOrden(orden: Orden): boolean {
    if (!this.#enviarYEsperar('accion', orden.mensaje.idAccion, orden.mensaje)) return false;
    this.#orden = orden;
    return true;
  }

  /** Vuelve a dar la orden rechazada por antigua, ya con la versión actual. */
  #repetirOrden(orden: Orden): void {
    const { vista, version } = this.#estado;
    const vigente = vista?.turno.numero === orden.turno && vista.turno.jugadorId === vista.yo;
    const repetida =
      vigente &&
      this.#mandarOrden({
        ...orden,
        mensaje: { ...orden.mensaje, idAccion: nuevoIdAccion(), versionEstado: version },
        repeticiones: orden.repeticiones + 1,
        porRepetir: false,
      });
    if (repetida) return;
    this.#liberar('accion');
  }

  diplomacia = (operacion: OperacionDiplomatica): boolean => {
    if (!this.#dentro || this.#estado.pendiente.diplomacia) return false;
    const idAccion = nuevoIdAccion();
    return this.#enviarYEsperar('diplomacia', idAccion, {
      t: 'diplomacia',
      partida: this.#estado.partida,
      idAccion,
      operacion,
    });
  };

  mensajeRapido = (tipo: TipoMensajeRapido, destino?: JugadorId): boolean => {
    const ahora = Date.now();
    if (ahora - this.#ultimoMensajeRapido < TIEMPOS.pausaMensajesMs) return false;
    const enviado = this.#enviar({
      t: 'mensajeRapido',
      partida: this.#estado.partida,
      tipo,
      ...(destino && { destino }),
    });
    if (enviado) this.#ultimoMensajeRapido = ahora;
    return enviado;
  };

  empezar = (): boolean => this.#ordenDeSala({ t: 'empezar' });
  anadirBot = (): boolean => this.#ordenDeSala({ t: 'anadirBot' });
  quitarBot = (jugadorId: JugadorId): boolean => this.#ordenDeSala({ t: 'quitarBot', jugadorId });
  volver = (): boolean => this.#ordenDeSala({ t: 'volver' });

  revancha = (): boolean =>
    this.#ordenDeSala({ t: 'revancha', partida: this.#estado.partida });

  descartarAviso = () => this.#cambiar({ aviso: null });

  #ordenDeSala(mensaje: MensajeCliente): boolean {
    if (this.#estado.pendiente.sala || !this.#enviar(mensaje)) return false;
    this.#marcar('sala', true);
    return true;
  }

  #enviarYEsperar(canal: 'accion' | 'diplomacia', id: string, mensaje: MensajeCliente): boolean {
    if (!this.#enviar(mensaje)) return false;
    this.#marcar(canal, id);
    return true;
  }

  #enviar(mensaje: MensajeCliente): boolean {
    const socket = this.#socket;
    if (!socket || !this.#dentro || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(mensaje));
    return true;
  }

  #marcar(canal: 'accion' | 'diplomacia' | 'sala', valor: string | true): void {
    clearTimeout(this.#esperas[canal]);
    this.#esperas[canal] = setTimeout(() => {
      // Solo el servidor sabe si una acción se ha cumplido: se le vuelve a preguntar al entrar.
      if (canal === 'accion') return this.#perderConexion();
      this.#liberar(canal);
      this.#avisar(null, 'El servidor no ha contestado. Comprueba el mapa antes de repetirlo.');
    }, TIEMPOS.respuestaMs);
    this.#cambiar({ pendiente: { ...this.#estado.pendiente, [canal]: valor } });
  }

  #liberar(...canales: ('accion' | 'diplomacia' | 'sala')[]): void {
    const pendiente = { ...this.#estado.pendiente };
    for (const canal of canales) {
      clearTimeout(this.#esperas[canal]);
      if (canal === 'accion') this.#orden = null;
      if (canal === 'sala') pendiente.sala = false;
      else pendiente[canal] = null;
    }
    this.#cambiar({ pendiente });
  }

  #liberarPorId(id: string | undefined): void {
    if (!id) return;
    if (this.#estado.pendiente.accion === id) this.#liberar('accion');
    if (this.#estado.pendiente.diplomacia === id) this.#liberar('diplomacia');
  }

  // ---------- Conexión ----------

  #conectar(): void {
    clearTimeout(this.#reintento);
    this.#soltarSocket();
    const crear = this.#opciones.crearSocket ?? ((url: string) => new WebSocket(url));
    const socket = crear(urlSocket(RUTAS.socketPartida(this.#opciones.codigo)));
    this.#socket = socket;
    this.#sinAbrir++;
    socket.onopen = () => {
      this.#sinAbrir = 0;
      // Se lee ahora y no al crear el cliente: otra pestaña puede haberlo guardado entretanto.
      const token = leerToken(this.#opciones.codigo);
      const unirse: MensajeCliente = {
        t: 'unirse',
        apodo: this.#opciones.apodo,
        ...(token && { token }),
      };
      socket.send(JSON.stringify(unirse));
      this.#programarLatido();
    };
    socket.onmessage = (evento) => this.#recibir(evento.data);
    socket.onclose = () => this.#perderConexion();
    socket.onerror = () => {
      // Siempre va seguido de `close`, que es donde se reintenta.
    };
  }

  #soltarSocket(codigo?: number): void {
    clearTimeout(this.#latido);
    clearTimeout(this.#silencio);
    this.#dentro = false;
    const socket = this.#socket;
    this.#socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close(codigo);
  }

  #perderConexion(): void {
    if (this.#detenido) return;
    this.#soltarSocket();
    const fallos = this.#estado.fallos + 1;
    // La acción en camino sigue pendiente: puede haberse cumplido aunque no llegara la respuesta.
    clearTimeout(this.#esperas.accion);
    this.#liberar('diplomacia', 'sala');
    this.#cambiar({ conexion: 'reconectando', fallos });
    const tope = Math.min(TIEMPOS.esperaMaximaMs, TIEMPOS.esperaMinimaMs * 2 ** (fallos - 1));
    // Con algo de azar, para que no vuelvan todos a la vez si se reinicia el servidor.
    this.#reintento = setTimeout(() => this.#conectar(), tope * (0.75 + Math.random() * 0.25));
    if (this.#sinAbrir >= TIEMPOS.intentosSinAbrir) void this.#mirarPlan();
  }

  async #mirarPlan(): Promise<void> {
    if (!(await planAgotado()) || this.#detenido || this.#dentro) return;
    this.#rechazar('sinPlazasHoy', MENSAJE_SIN_PLAZAS_HOY);
    // Mirando el final no se cambia de pantalla: se dice allí.
    this.#avisar('sinPlazasHoy', MENSAJE_SIN_PLAZAS_HOY);
  }

  #rechazar(codigo: CodigoError, mensaje: string): void {
    this.detener();
    this.#cambiar({ rechazo: { id: this.#siguienteId++, codigo, mensaje } });
  }

  #reintentarYa = (): void => {
    if (!this.#detenido && this.#estado.conexion === 'reconectando') this.#conectar();
  };

  /** Un corte de red no cierra el WebSocket: sin esto se tardaría un latido entero en notarlo. */
  #alQuedarSinRed = (): void => {
    if (this.#estado.conexion !== 'reconectando') this.#perderConexion();
  };

  #alVolver = (): void => {
    if (document.visibilityState !== 'visible' || this.#detenido) return;
    if (this.#socket && this.#dentro) this.#mandarLatido();
    else this.#reintentarYa();
  };

  #programarLatido(): void {
    clearTimeout(this.#latido);
    this.#latido = setTimeout(() => this.#mandarLatido(), TIEMPOS.latidoMs);
  }

  #mandarLatido(): void {
    if (this.#socket?.readyState !== WebSocket.OPEN) return;
    this.#socket.send(LATIDO.ping);
    clearTimeout(this.#silencio);
    this.#silencio = setTimeout(() => this.#perderConexion(), TIEMPOS.silencioMs);
  }

  // ---------- Recepción ----------

  #recibir(datos: unknown): void {
    clearTimeout(this.#silencio);
    this.#programarLatido();
    if (datos === LATIDO.pong || typeof datos !== 'string') return;
    let json: unknown;
    try {
      json = JSON.parse(datos);
    } catch {
      json = null;
    }
    const mensaje = esquemaMensajeServidor.safeParse(json);
    if (!mensaje.success) {
      this.#avisar(null, 'Ha llegado un dato que no se entiende. Si algo no cuadra, recarga.');
      return;
    }
    this.#atender(mensaje.data);
  }

  #atender(mensaje: MensajeServidor): void {
    switch (mensaje.t) {
      case 'bienvenida':
        guardarToken(this.#opciones.codigo, mensaje.token);
        this.#dentro = true;
        this.#cambiar({ conexion: 'conectado', fallos: 0, jugadorId: mensaje.jugadorId });
        // Con el mismo identificador, el servidor no la aplica dos veces.
        if (this.#orden) this.#mandarOrden({ ...this.#orden, porRepetir: false });
        return;

      case 'sala': {
        const { t: _t, ...sala } = mensaje;
        this.#cambiar({ sala });
        this.#liberar('sala');
        return;
      }

      case 'vista':
        this.#cambiarDePartida(mensaje.partida);
        this.#cambiar({
          vista: mensaje.vista,
          version: mensaje.version,
          finTurnoMs: mensaje.finTurnoMs,
          desfaseMs: mensaje.ahoraMs - Date.now(),
          ...(mensaje.idAccion &&
            mensaje.idAccion === this.#estado.pendiente.accion && {
              cumplidas: this.#estado.cumplidas + 1,
            }),
        });
        this.#liberarPorId(mensaje.idAccion);
        if (this.#orden?.porRepetir) this.#repetirOrden(this.#orden);
        return;

      case 'eventos': {
        this.#cambiarDePartida(mensaje.partida);
        const nuevas = mensaje.eventos.map((evento) => ({ id: this.#siguienteId++, evento }));
        this.#cambiar({ cronica: [...this.#estado.cronica, ...nuevas].slice(-MAXIMO_CRONICA) });
        return;
      }

      case 'error':
        this.#atenderError(mensaje);
        return;
    }
  }

  /** Ha empezado la revancha: lo que quedaba de la partida anterior ya no vale. */
  #cambiarDePartida(partida: number): void {
    if (partida === this.#estado.partida) return;
    this.#liberar('accion', 'diplomacia');
    this.#cambiar({ partida, cronica: [], aviso: null });
  }

  #atenderError(error: Extract<MensajeServidor, { t: 'error' }>): void {
    // Se está mirando el final y la revancha ha empezado con los demás.
    const sinMi = error.codigo === 'partidaEmpezada' && this.#estado.vista?.fase === 'terminada';
    if ((!this.#dentro || sinMi) && RECHAZOS.has(error.codigo)) {
      if (error.codigo === 'tokenInvalido') olvidarToken(this.#opciones.codigo);
      this.#rechazar(error.codigo, error.mensaje);
      return;
    }
    const { pendiente } = this.#estado;
    // Responde a una orden de la partida anterior, que ya se ha olvidado.
    if (
      error.codigo === 'versionAntigua' &&
      error.idAccion !== pendiente.accion &&
      error.idAccion !== pendiente.diplomacia
    )
      return;
    const orden = this.#orden;
    if (
      error.codigo === 'versionAntigua' &&
      orden?.mensaje.idAccion === error.idAccion &&
      orden &&
      REPETIBLES.has(orden.mensaje.accion.tipo) &&
      orden.repeticiones < MAXIMO_REPETICIONES
    ) {
      // La vista nueva puede haber llegado ya o venir detrás.
      if (this.#estado.version > orden.mensaje.versionEstado) this.#repetirOrden(orden);
      else this.#orden = { ...orden, porRepetir: true };
      return;
    }
    if (error.idAccion) this.#liberarPorId(error.idAccion);
    // Sin identificador no se sabe a qué orden responde: se liberan todas.
    else this.#liberar('accion', 'diplomacia', 'sala');

    this.#avisar(
      error.codigo,
      error.codigo === 'versionAntigua'
        ? 'Algo ha cambiado justo cuando dabas la orden. Ya ves la situación actual: repítela si aún te conviene.'
        : error.mensaje,
    );
  }

  #avisar(codigo: CodigoError | null, mensaje: string): void {
    this.#cambiar({ aviso: { id: this.#siguienteId++, codigo, mensaje } });
  }

  #cambiar(cambios: Partial<EstadoCliente>): void {
    this.#estado = { ...this.#estado, ...cambios };
    for (const avisar of this.#oyentes) avisar();
  }
}

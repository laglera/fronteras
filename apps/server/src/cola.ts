import { DurableObject } from 'cloudflare:workers';
import {
  BALANCE,
  esquemaMensajeCliente,
  LATIDO,
  LIMITES,
  type MensajeCliente,
} from '@fronteras/shared';
import { aforoGlobal, CABECERA_CONEXION, rechazoDe, siCabe } from './aforo';
import { conCodigoLibre } from './azar';
import {
  contarMensaje,
  enviar,
  exigirFrecuencia,
  leerJson,
  nuevaVentana,
  type Ventana,
} from './conexion';
import {
  CIERRE_RECHAZO,
  comoRechazo,
  MENSAJE_ERROR_INTERNO,
  Rechazo,
  registrarError,
} from './errores';

/**
 * La cola son sus conexiones: esto va unido a cada WebSocket, así que sobrevive a la hibernación
 * y desaparece con quien se va.
 */
interface Conexion extends Ventana {
  apodo: string | null;
  /** Orden de llegada a la cola. */
  llegada: number;
  /** Ya ha tenido su sitio en la cola: cada conexión ocupa como mucho uno. */
  usada: boolean;
  /** Resumen de la conexión de red, para contarle la partida. */
  origen: string;
}

interface EnEspera {
  ws: WebSocket;
  apodo: string;
  llegada: number;
  origen: string;
}

const NOMBRE_COLA = 'global';
const CIERRE_ERROR_INTERNO = 1011;
const CLAVE_EMPIEZA = 'empiezaMs';

export const colaGlobal = (env: Env) => env.COLA.getByName(NOMBRE_COLA);

/** Reúne a quienes buscan una partida aleatoria. Hay un solo objeto para todo el juego. */
export class Cola extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LATIDO.ping, LATIDO.pong));
  }

  override fetch(request: Request): Response {
    const { 0: cliente, 1: servidor } = new WebSocketPair();
    this.ctx.acceptWebSocket(servidor);
    this.guardarConexion(servidor, {
      apodo: null,
      llegada: 0,
      usada: false,
      origen: request.headers.get(CABECERA_CONEXION) ?? '',
      ...nuevaVentana(),
    });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  override async webSocketMessage(ws: WebSocket, texto: string | ArrayBuffer): Promise<void> {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      const conexion = contarMensaje(this.conexion(ws));
      this.guardarConexion(ws, conexion);
      exigirFrecuencia(conexion);
      const mensaje = esquemaMensajeCliente.safeParse(leerJson(texto));
      if (!mensaje.success) throw new Rechazo('mensajeInvalido', 'Mensaje no válido.');
      this.entrar(ws, conexion, mensaje.data);
    } catch (error) {
      const rechazo = comoRechazo(error);
      if (!rechazo) registrarError('mensaje de la cola', error);
      enviar(ws, {
        t: 'error',
        codigo: rechazo?.codigo ?? 'errorInterno',
        mensaje: rechazo?.message ?? MENSAJE_ERROR_INTERNO,
      });
      if (rechazo?.cerrar) {
        this.salir(ws);
        ws.close(CIERRE_RECHAZO, rechazo.codigo);
      }
      return;
    }
    if (this.enEspera().length >= BALANCE.partida.maxJugadores) await this.emparejar();
  }

  override webSocketClose(ws: WebSocket): void {
    this.salir(ws);
    // Completa el cierre; si no, la otra parte se queda esperándolo.
    ws.close();
  }

  override webSocketError(ws: WebSocket): void {
    this.salir(ws);
  }

  /** La hora guardada decide: una alarma repetida o adelantada no empareja a nadie. */
  override async alarm(): Promise<void> {
    const empiezaMs = this.empiezaMs();
    if (empiezaMs === undefined) return;
    if (Date.now() < empiezaMs) this.ctx.waitUntil(this.ctx.storage.setAlarm(empiezaMs));
    else await this.emparejar();
  }

  private conexion(ws: WebSocket): Conexion {
    return ws.deserializeAttachment() as Conexion;
  }

  private guardarConexion(ws: WebSocket, conexion: Conexion): void {
    ws.serializeAttachment(conexion);
  }

  private empiezaMs(): number | undefined {
    return this.ctx.storage.kv.get<number>(CLAVE_EMPIEZA);
  }

  /** Por orden de llegada. */
  private enEspera(): EnEspera[] {
    return this.ctx
      .getWebSockets()
      .flatMap((ws) => {
        if (ws.readyState !== WebSocket.OPEN) return [];
        const { apodo, llegada, usada, origen } = this.conexion(ws);
        return apodo !== null && !usada ? [{ ws, apodo, llegada, origen }] : [];
      })
      .sort((a, b) => a.llegada - b.llegada);
  }

  private entrar(ws: WebSocket, conexion: Conexion, mensaje: MensajeCliente): void {
    if (mensaje.t !== 'unirse' || mensaje.token !== undefined) {
      throw new Rechazo('mensajeInvalido', 'En la cola solo se puede entrar con un apodo.');
    }
    if (conexion.apodo !== null) throw new Rechazo('mensajeInvalido', 'Ya has entrado en la cola.');

    const esperando = this.enEspera();
    // La primera persona pone en marcha el reloj, aunque quede una hora antigua de un reinicio.
    if (esperando.length === 0) {
      const empiezaMs = Date.now() + LIMITES.esperaColaMs;
      this.ctx.storage.kv.put(CLAVE_EMPIEZA, empiezaMs);
      this.ctx.waitUntil(this.ctx.storage.setAlarm(empiezaMs));
    }
    const llegada = (esperando.at(-1)?.llegada ?? 0) + 1;
    this.guardarConexion(ws, { ...conexion, apodo: mensaje.apodo, llegada });
    this.avisar();
  }

  private salir(ws: WebSocket): void {
    const conexion = this.conexion(ws);
    if (conexion.apodo === null || conexion.usada) return;
    this.guardarConexion(ws, { ...conexion, usada: true });
    if (this.enEspera().length === 0) this.pararReloj();
    else this.avisar();
  }

  private pararReloj(): void {
    this.ctx.storage.kv.delete(CLAVE_EMPIEZA);
    this.ctx.waitUntil(this.ctx.storage.deleteAlarm());
  }

  private avisar(): void {
    const esperando = this.enEspera();
    const mensaje = {
      t: 'cola',
      personas: esperando.length,
      empiezaMs: this.empiezaMs()!,
      ahoraMs: Date.now(),
    } as const;
    for (const { ws } of esperando) enviar(ws, mensaje);
  }

  /**
   * Saca de la cola a quienes esperan y crea su partida. Salen antes de la primera espera, así que
   * lo que llegue mientras tanto ya pertenece al grupo siguiente.
   */
  private async emparejar(): Promise<void> {
    const grupo = this.enEspera();
    for (const { ws } of grupo) this.guardarConexion(ws, { ...this.conexion(ws), usada: true });
    this.pararReloj();
    if (grupo.length === 0) return;

    try {
      const negativa = await siCabe(aforoGlobal(this.env)?.empezarAleatoria(grupo[0]!.origen));
      if (negativa) throw rechazoDe(negativa);
      const apodos = grupo.map((g) => g.apodo);
      const { codigo, resultado: sitios } = await conCodigoLibre((codigo) =>
        this.env.PARTIDAS.getByName(codigo).crearAleatoria(codigo, apodos),
      );
      grupo.forEach(({ ws }, i) => {
        const { jugadorId, token } = sitios[i]!;
        enviar(ws, { t: 'emparejado', codigo, jugadorId, token });
      });
    } catch (error) {
      const rechazo = comoRechazo(error);
      if (!rechazo) registrarError('emparejamiento', error);
      const codigo = rechazo?.codigo ?? 'errorInterno';
      for (const { ws } of grupo) {
        enviar(ws, { t: 'error', codigo, mensaje: rechazo?.message ?? MENSAJE_ERROR_INTERNO });
        ws.close(rechazo ? CIERRE_RECHAZO : CIERRE_ERROR_INTERNO, codigo);
      }
    }
  }
}

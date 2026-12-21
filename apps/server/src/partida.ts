import { DurableObject } from 'cloudflare:workers';
import {
  BALANCE,
  esquemaIdAccion,
  esquemaMensajeCliente,
  LATIDO,
  LIMITES,
  type EstadoPartida,
  type Evento,
  type Exito,
  type JugadorId,
  type MensajeCliente,
  type MensajeServidor,
  type Motor,
  type ResultadoMotor,
} from '@fronteras/shared';
import { Almacen, type JugadorSala, type Sala, type TipoSala } from './almacen';
import { nuevaSemilla, nuevoToken } from './azar';
import {
  CIERRE_RECHAZO,
  MENSAJE_ERROR_INTERNO,
  Rechazo,
  registrarError,
  salaInexistente,
  socketRechazado,
} from './errores';

/** Lo que se recuerda de cada conexión. Va unido al WebSocket para sobrevivir a la hibernación. */
interface Conexion {
  jugadorId: JugadorId | null;
  inicioVentanaMs: number;
  mensajes: number;
}

type MensajeDe<T extends MensajeCliente['t']> = Extract<MensajeCliente, { t: T }>;
type SalaEmpezada = Sala & { estado: EstadoPartida };

const IDS: readonly JugadorId[] = ['j1', 'j2', 'j3', 'j4'];
const APODOS_BOT = ['Bot Ámbar', 'Bot Cobalto', 'Bot Jade', 'Bot Carmín'];

/**
 * Antes de empezar, tiempo que se guarda el sitio de quien se desconecta. Después lo pierde solo
 * si hace falta: porque otra persona lo necesita o porque la partida empieza.
 */
export const RESERVA_SITIO_MS = 30_000;

/** A partir de este múltiplo del límite de mensajes, la conexión se cierra. */
const FACTOR_CIERRE = 2;

const codificador = new TextEncoder();

/**
 * Una partida: su sala, sus conexiones y su temporizador.
 *
 * Cada mensaje se atiende de principio a fin sin esperas intermedias, así que no se mezclan. El
 * sistema retiene lo que se envía hasta que lo escrito antes está guardado en disco.
 */
export abstract class PartidaBase extends DurableObject<Env> {
  protected abstract readonly motor: Motor;
  private readonly almacen: Almacen;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.almacen = new Almacen(ctx.storage);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LATIDO.ping, LATIDO.pong));
  }

  /** Devuelve false si el código ya está ocupado. */
  crear(codigo: string, tipo: TipoSala): boolean {
    return this.almacen.crear(codigo, tipo);
  }

  // ---------- Conexiones ----------

  override fetch(): Response {
    if (!this.almacen.sala()) return socketRechazado(salaInexistente());
    const { 0: cliente, 1: servidor } = new WebSocketPair();
    this.ctx.acceptWebSocket(servidor);
    this.guardarConexion(servidor, { jugadorId: null, inicioVentanaMs: Date.now(), mensajes: 0 });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  override webSocketMessage(ws: WebSocket, texto: string | ArrayBuffer): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    let idAccion: string | undefined;
    try {
      this.contarMensaje(ws);
      const json = leerJson(texto);
      idAccion = esquemaIdAccion.safeParse((json as { idAccion?: unknown } | null)?.idAccion).data;
      const mensaje = esquemaMensajeCliente.safeParse(json);
      if (!mensaje.success) throw new Rechazo('mensajeInvalido', 'Mensaje no válido.');
      this.procesar(ws, mensaje.data);
    } catch (error) {
      const rechazo = error instanceof Rechazo ? error : null;
      if (!rechazo) registrarError('mensaje', error);
      this.enviar(ws, {
        t: 'error',
        ...(idAccion && { idAccion }),
        codigo: rechazo?.codigo ?? 'errorInterno',
        mensaje: rechazo?.message ?? MENSAJE_ERROR_INTERNO,
      });
      if (rechazo?.cerrar) {
        this.desconectar(ws);
        ws.close(CIERRE_RECHAZO, rechazo.codigo);
      }
    }
  }

  override webSocketClose(ws: WebSocket): void {
    this.desconectar(ws);
    // Completa el cierre; si no, la otra parte se queda esperándolo.
    ws.close();
  }

  override webSocketError(ws: WebSocket): void {
    this.desconectar(ws);
  }

  private desconectar(ws: WebSocket): void {
    const conexion = this.conexion(ws);
    const { jugadorId } = conexion;
    if (!jugadorId) return;
    this.guardarConexion(ws, { ...conexion, jugadorId: null });
    if (this.conectados().has(jugadorId)) return;
    this.almacen.marcarDesconexion(jugadorId, Date.now());
    this.difundirSala();
  }

  private conexion(ws: WebSocket): Conexion {
    return ws.deserializeAttachment() as Conexion;
  }

  private guardarConexion(ws: WebSocket, conexion: Conexion): void {
    ws.serializeAttachment(conexion);
  }

  private contarMensaje(ws: WebSocket): void {
    const ahora = Date.now();
    const conexion = this.conexion(ws);
    if (ahora - conexion.inicioVentanaMs >= LIMITES.ventanaMensajesMs) {
      conexion.inicioVentanaMs = ahora;
      conexion.mensajes = 0;
    }
    conexion.mensajes++;
    this.guardarConexion(ws, conexion);
    if (conexion.mensajes > LIMITES.mensajesPorVentana) {
      throw new Rechazo(
        'demasiadosMensajes',
        'Vas demasiado rápido. Espera unos segundos.',
        conexion.mensajes > LIMITES.mensajesPorVentana * FACTOR_CIERRE,
      );
    }
  }

  /** Conexiones abiertas de quienes ya se han unido. */
  private unidos(): { ws: WebSocket; jugadorId: JugadorId }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      if (ws.readyState !== WebSocket.OPEN) return [];
      const { jugadorId } = this.conexion(ws);
      return jugadorId ? [{ ws, jugadorId }] : [];
    });
  }

  private conectados(): Set<JugadorId> {
    return new Set(this.unidos().map((u) => u.jugadorId));
  }

  // ---------- Órdenes ----------

  private procesar(ws: WebSocket, mensaje: MensajeCliente): void {
    let sala = this.almacen.sala();
    if (!sala) throw salaInexistente();
    // El turno acaba a su hora aunque el temporizador se retrase.
    if (this.vencerTurno(sala)) sala = this.almacen.sala()!;

    if (mensaje.t === 'unirse') return this.unirse(ws, sala, mensaje);

    const { jugadorId } = this.conexion(ws);
    if (!jugadorId) throw new Rechazo('noEstasEnLaSala', 'Primero tienes que entrar en la sala.');

    switch (mensaje.t) {
      case 'empezar':
        return this.empezar(sala, jugadorId);
      case 'anadirBot':
        return this.anadirBot(sala, jugadorId);
      case 'accion':
        return this.accion(ws, empezada(sala), jugadorId, mensaje);
      case 'diplomacia':
        return this.diplomacia(ws, empezada(sala), jugadorId, mensaje);
      case 'mensajeRapido':
        return this.mensajeRapido(empezada(sala), jugadorId, mensaje);
    }
  }

  private unirse(ws: WebSocket, sala: Sala, { apodo, token }: MensajeDe<'unirse'>): void {
    const conexion = this.conexion(ws);
    if (conexion.jugadorId) throw new Rechazo('mensajeInvalido', 'Ya has entrado en esta sala.');

    const jugador = token
      ? this.almacen.jugadores().find((j) => j.token === token)
      : this.ocuparSitio(sala, apodo);
    if (!jugador?.token) {
      throw new Rechazo('tokenInvalido', 'Ya no tienes un sitio guardado en esta partida.');
    }

    this.almacen.marcarDesconexion(jugador.id, null);
    this.guardarConexion(ws, { ...conexion, jugadorId: jugador.id });
    this.enviar(ws, { t: 'bienvenida', jugadorId: jugador.id, token: jugador.token });
    this.difundirSala();
    if (sala.estado) this.enviarVista(ws, empezada(sala), jugador.id);
  }

  private ocuparSitio(sala: Sala, apodo: string): JugadorSala {
    if (sala.fase !== 'esperando') {
      throw new Rechazo('partidaEmpezada', 'La partida ya ha empezado.', true);
    }
    if (this.almacen.jugadores().length >= BALANCE.partida.maxJugadores) {
      const ausente = this.sitiosSinReserva()[0];
      if (!ausente) throw new Rechazo('salaLlena', 'La sala está llena.', true);
      this.almacen.quitarJugador(ausente.id);
    }
    const jugador = { id: this.idLibre(), apodo, esBot: false, token: nuevoToken() };
    this.almacen.anadirJugador(jugador);
    return { ...jugador, desconectadoMs: null };
  }

  private idLibre(): JugadorId {
    const ocupados = new Set(this.almacen.jugadores().map((j) => j.id));
    return IDS.find((id) => !ocupados.has(id))!;
  }

  /** Personas que llevan fuera más tiempo del que se guarda su sitio; primero, la que más. */
  private sitiosSinReserva(): JugadorSala[] {
    const ahora = Date.now();
    const conectados = this.conectados();
    const ausentes = this.almacen.jugadores().filter((j) => !j.esBot && !conectados.has(j.id));
    for (const j of ausentes) {
      // Un reinicio puede cortar conexiones sin avisar: la reserva cuenta desde que se detecta.
      if (j.desconectadoMs === null) {
        j.desconectadoMs = ahora;
        this.almacen.marcarDesconexion(j.id, ahora);
      }
    }
    return ausentes
      .filter((j) => ahora - j.desconectadoMs! >= RESERVA_SITIO_MS)
      .sort((a, b) => a.desconectadoMs! - b.desconectadoMs!);
  }

  /**
   * La primera persona que entró. Mientras no está conectada hace de anfitriona la siguiente que
   * sí lo esté, para que la sala no se quede bloqueada.
   */
  private anfitrion(jugadores: readonly JugadorSala[]): JugadorId {
    const conectados = this.conectados();
    const personas = jugadores.filter((j) => !j.esBot);
    return (personas.find((j) => conectados.has(j.id)) ?? personas[0])!.id;
  }

  private exigirAnfitrionEsperando(sala: Sala, jugadorId: JugadorId): void {
    if (sala.fase !== 'esperando') {
      throw new Rechazo('partidaEmpezada', 'La partida ya ha empezado.');
    }
    if (this.anfitrion(this.almacen.jugadores()) !== jugadorId) {
      throw new Rechazo('noEresAnfitrion', 'Solo puede hacerlo quien ha creado la sala.');
    }
  }

  private anadirBot(sala: Sala, jugadorId: JugadorId): void {
    this.exigirAnfitrionEsperando(sala, jugadorId);
    const jugadores = this.almacen.jugadores();
    if (jugadores.length >= BALANCE.partida.maxJugadores) {
      throw new Rechazo('salaLlena', 'La sala está llena.');
    }
    const apodo = APODOS_BOT.find((a) => !jugadores.some((j) => j.apodo === a))!;
    this.almacen.anadirJugador({ id: this.idLibre(), apodo, esBot: true, token: null });
    this.difundirSala();
  }

  private empezar(sala: Sala, jugadorId: JugadorId): void {
    this.exigirAnfitrionEsperando(sala, jugadorId);
    const fuera = new Set(this.sitiosSinReserva().map((j) => j.id));
    const jugadores = this.almacen.jugadores().filter((j) => !fuera.has(j.id));
    if (jugadores.length < BALANCE.partida.minJugadores) {
      throw new Rechazo('faltanJugadores', 'Hacen falta al menos 2 jugadores.');
    }
    // Se quitará cuando `cambiarPartida` programe los turnos de los bots.
    if (jugadores.some((j) => j.esBot)) {
      throw new Rechazo('faltanJugadores', 'Todavía no se puede empezar una partida con bots.');
    }

    const resultado = this.motor.crearPartida({
      semilla: nuevaSemilla(),
      participantes: jugadores.map(({ id, apodo, esBot }) => ({ id, apodo, esBot })),
    });
    for (const id of fuera) this.almacen.quitarJugador(id);
    this.cambiarPartida(sala, resultado, { subeVersion: true });
  }

  private accion(
    ws: WebSocket,
    sala: SalaEmpezada,
    jugadorId: JugadorId,
    { idAccion, versionEstado, accion }: MensajeDe<'accion'>,
  ): void {
    if (this.almacen.accionAplicada(jugadorId, idAccion)) {
      return this.enviarVista(ws, sala, jugadorId, idAccion);
    }
    if (versionEstado !== sala.version) {
      this.enviar(ws, {
        t: 'error',
        idAccion,
        codigo: 'versionAntigua',
        mensaje: 'La partida ha cambiado. Revisa el mapa y vuelve a intentarlo.',
      });
      return this.enviarVista(ws, sala, jugadorId);
    }
    const resultado = exito(this.motor.aplicarAccion(sala.estado, jugadorId, accion));
    this.cambiarPartida(sala, resultado, { subeVersion: true, autor: { jugadorId, idAccion } });
  }

  private diplomacia(
    ws: WebSocket,
    sala: SalaEmpezada,
    jugadorId: JugadorId,
    { idAccion, operacion }: MensajeDe<'diplomacia'>,
  ): void {
    if (this.almacen.accionAplicada(jugadorId, idAccion)) {
      return this.enviarVista(ws, sala, jugadorId, idAccion);
    }
    const resultado = exito(this.motor.aplicarDiplomacia(sala.estado, jugadorId, operacion));
    // Proponer y rechazar no cambian nada para quien está jugando su turno.
    const privada =
      operacion.tipo === 'proponer' || (operacion.tipo === 'responder' && !operacion.aceptar);
    this.cambiarPartida(sala, resultado, {
      subeVersion: !privada,
      autor: { jugadorId, idAccion },
    });
  }

  private mensajeRapido(
    sala: SalaEmpezada,
    de: JugadorId,
    { tipo, destino }: MensajeDe<'mensajeRapido'>,
  ): void {
    if (tipo === 'cuidado' && !destino) {
      throw new Rechazo('mensajeInvalido', 'Falta indicar de quién hay que tener cuidado.');
    }
    if (destino && !this.almacen.jugadores().some((j) => j.id === destino)) {
      throw new Rechazo('jugadorDesconocido', 'Ese jugador no está en la partida.');
    }
    const evento: Evento = { tipo: 'mensajeRapido', de, mensaje: tipo, destino: destino ?? null };
    for (const { ws } of this.unidos()) {
      this.enviar(ws, { t: 'eventos', version: sala.version, eventos: [evento] });
    }
  }

  // ---------- Partida y temporizador ----------

  /** Único camino por el que cambia una partida: primero se guarda y después se envía. */
  private cambiarPartida(
    sala: Sala,
    { estado, eventos }: Exito,
    cambio: { subeVersion: boolean; autor?: { jugadorId: JugadorId; idAccion: string } },
  ): void {
    const mismoTurno = sala.estado?.turno.numero === estado.turno.numero;
    const terminada = estado.fase === 'terminada';
    const nueva: SalaEmpezada = {
      ...sala,
      fase: estado.fase,
      version: sala.version + (cambio.subeVersion ? 1 : 0),
      finTurnoMs: terminada
        ? null
        : mismoTurno
          ? sala.finTurnoMs
          : Date.now() + BALANCE.turno.duracionMs,
      estado,
    };
    this.almacen.guardarPartida(nueva, cambio.autor);
    if (nueva.finTurnoMs !== sala.finTurnoMs) this.programarAlarma(nueva.finTurnoMs);

    if (nueva.fase !== sala.fase) this.difundirSala();
    for (const { ws, jugadorId } of this.unidos()) {
      const suyos = this.motor.eventosPara(eventos, jugadorId);
      const esAutor = jugadorId === cambio.autor?.jugadorId;
      // A los demás no se les envía nada: hasta una vista igual delataría que hay una propuesta.
      if (!cambio.subeVersion && !esAutor && suyos.length === 0) continue;
      if (suyos.length > 0) {
        this.enviar(ws, { t: 'eventos', version: nueva.version, eventos: suyos });
      }
      this.enviarVista(ws, nueva, jugadorId, esAutor ? cambio.autor?.idAccion : undefined);
    }
  }

  /** Va en el mismo guardado que la partida porque no hay ninguna espera entre los dos. */
  private programarAlarma(cuando: number | null): void {
    this.ctx.waitUntil(
      cuando === null ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(cuando),
    );
  }

  /**
   * La hora guardada decide, no la alarma: si se ejecuta dos veces, la segunda encuentra un turno
   * nuevo sin agotar y solo vuelve a programarse.
   */
  override alarm(): void {
    const sala = this.almacen.sala();
    if (!sala || sala.finTurnoMs === null) return;
    if (!this.vencerTurno(sala)) this.programarAlarma(sala.finTurnoMs);
  }

  /** Termina el turno en curso si se ha agotado su tiempo. */
  private vencerTurno(sala: Sala): boolean {
    if (!sala.estado || sala.finTurnoMs === null || Date.now() < sala.finTurnoMs) return false;
    const { jugadorId } = sala.estado.turno;
    const resultado = this.motor.aplicarAccion(sala.estado, jugadorId, { tipo: 'terminarTurno' });
    if (!resultado.ok) throw new Error(`No se puede terminar el turno: ${resultado.error.codigo}`);
    this.cambiarPartida(sala, resultado, { subeVersion: true });
    return true;
  }

  // ---------- Envíos ----------

  private difundirSala(): void {
    const sala = this.almacen.sala();
    const unidos = this.unidos();
    if (!sala || unidos.length === 0) return;
    const jugadores = this.almacen.jugadores();
    const conectados = this.conectados();
    const mensaje: MensajeServidor = {
      t: 'sala',
      codigo: sala.codigo,
      tipo: sala.tipo,
      fase: sala.fase,
      anfitrion: this.anfitrion(jugadores),
      participantes: jugadores.map(({ id, apodo, esBot }) => ({
        id,
        apodo,
        esBot,
        conectado: esBot || conectados.has(id),
        sustituidoPorBot: false,
      })),
    };
    for (const { ws } of unidos) this.enviar(ws, mensaje);
  }

  private enviarVista(
    ws: WebSocket,
    sala: SalaEmpezada,
    jugadorId: JugadorId,
    idAccion?: string,
  ): void {
    this.enviar(ws, {
      t: 'vista',
      version: sala.version,
      vista: this.motor.vistaPara(sala.estado, jugadorId),
      finTurnoMs: sala.finTurnoMs,
      ahoraMs: Date.now(),
      ...(idAccion && { idAccion }),
    });
  }

  private enviar(ws: WebSocket, mensaje: MensajeServidor): void {
    const texto = JSON.stringify(mensaje);
    try {
      ws.send(texto);
    } catch {
      // Se ha cerrado mientras tanto. No debe impedir que el resto reciba lo suyo.
    }
  }
}

function leerJson(texto: string | ArrayBuffer): unknown {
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

function empezada(sala: Sala): SalaEmpezada {
  if (!sala.estado) throw new Rechazo('partidaNoEmpezada', 'La partida aún no ha empezado.');
  return { ...sala, estado: sala.estado };
}

function exito(resultado: ResultadoMotor): Exito {
  if (!resultado.ok) throw new Rechazo(resultado.error.codigo, resultado.error.mensaje);
  return resultado;
}

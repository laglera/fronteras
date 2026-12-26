import { DurableObject } from 'cloudflare:workers';
import {
  BALANCE,
  CIERRE_AL_SALIR,
  esquemaAccion,
  esquemaIdAccion,
  esquemaMensajeCliente,
  LATIDO,
  LIMITES,
  plazasNecesarias,
  segunJugadores,
  type Accion,
  type EstadoPartida,
  type Evento,
  type Exito,
  type JugadorId,
  type MensajeCliente,
  type MensajeServidor,
  type Motor,
  type OperacionDiplomatica,
  type ResultadoMotor,
} from '@fronteras/shared';
import { aforoGlobal, rechazoDe, siCabe } from './aforo';
import {
  Almacen,
  type FaseSala,
  type JugadorNuevo,
  type JugadorSala,
  type Sala,
  type TipoSala,
} from './almacen';
import { nuevaSemilla, nuevoToken } from './azar';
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
  salaInexistente,
  socketRechazado,
} from './errores';

/** Lo que se recuerda de cada conexión. Va unido al WebSocket para sobrevivir a la hibernación. */
interface Conexion extends Ventana {
  jugadorId: JugadorId | null;
}

type MensajeDe<T extends MensajeCliente['t']> = Extract<MensajeCliente, { t: T }>;
type SalaEmpezada = Sala & { estado: EstadoPartida };

const IDS: readonly JugadorId[] = ['j1', 'j2', 'j3', 'j4'];
/** Sin nombres de color, que se confundirían con el del asiento. */
const APODOS_BOT = ['Bot Lince', 'Bot Búho', 'Bot Zorro', 'Bot Tejón'];

/**
 * Antes de empezar, tiempo que se guarda el sitio de quien se desconecta. Después lo pierde solo
 * si hace falta: porque otra persona lo necesita o porque la partida empieza.
 */
export const RESERVA_SITIO_MS = 30_000;

const MINUTO_MS = 60_000;

/**
 * Tiempo sin nadie conectado tras el que se borra. Antes de empezar da para enviar el enlace desde
 * el móvil, que corta la conexión al cambiar de aplicación.
 */
export const CADUCIDAD_MS = {
  /** Desde que se crea, si no llega a entrar nadie. */
  sinEntrar: 5 * MINUTO_MS,
  esperando: 30 * MINUTO_MS,
  enCurso: 10 * MINUTO_MS,
  terminada: 24 * 60 * MINUTO_MS,
} as const;

/**
 * Al acabar una partida, lo que se espera a quien se desconecta sin decir que se va: puede estar
 * recargando la página. Mientras, no empieza la revancha.
 */
export const RECARGA_MS = 5_000;

/** Tiempo que le queda como mínimo a quien recupera el control en mitad de su turno. */
export const MINIMO_AL_VOLVER_MS = 20_000;

/**
 * Operaciones diplomáticas seguidas que pueden encadenar los bots. No se alcanza jugando: evita
 * que dos bots se queden negociando entre ellos sin fin.
 */
export const TOPE_DIPLOMACIA_BOTS = 20;

/**
 * Una partida: su sala, sus conexiones y su temporizador.
 *
 * Cada mensaje se atiende de principio a fin sin esperas intermedias, así que no se mezclan. El
 * sistema retiene lo que se envía hasta que lo escrito antes está guardado en disco.
 */
export abstract class PartidaBase extends DurableObject<Env> {
  protected abstract readonly motor: Motor;
  private readonly almacen: Almacen;
  /** Hora de la alarma, para no reescribirla sin cambios. undefined si no se sabe. */
  private alarmaMs: number | null | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.almacen = new Almacen(ctx.storage);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LATIDO.ping, LATIDO.pong));
  }

  /** Devuelve false si el código ya está ocupado. */
  crear(codigo: string, tipo: TipoSala): boolean {
    if (!this.almacen.crear(codigo, tipo, Date.now() + CADUCIDAD_MS.sinEntrar)) return false;
    this.programarAlarma();
    this.avisarAforo(codigo, 'esperando');
    return true;
  }

  /**
   * Crea una partida ya empezada para quienes se han encontrado en la cola y devuelve sus sitios
   * en el mismo orden, o null si el código está ocupado. Todos cuentan como desconectados hasta
   * que entran con su token.
   */
  crearAleatoria(
    codigo: string,
    apodos: readonly string[],
  ): { jugadorId: JugadorId; token: string }[] | null {
    if (!this.crear(codigo, 'aleatoria')) return null;
    const personas = apodos.map((apodo, i) => ({
      id: IDS[i]!,
      apodo,
      esBot: false,
      token: nuevoToken(),
    }));
    for (const persona of personas) {
      this.almacen.anadirJugador(persona);
      this.almacen.marcarDesconexion(persona.id, Date.now());
    }
    this.comenzar(this.almacen.sala()!, personas);
    return personas.map(({ id, token }) => ({ jugadorId: id, token }));
  }

  // ---------- Conexiones ----------

  override fetch(): Response {
    if (!this.almacen.sala()) return socketRechazado(salaInexistente());
    const { 0: cliente, 1: servidor } = new WebSocketPair();
    this.ctx.acceptWebSocket(servidor);
    this.guardarConexion(servidor, { jugadorId: null, ...nuevaVentana() });
    return new Response(null, { status: 101, webSocket: cliente });
  }

  override webSocketMessage(ws: WebSocket, texto: string | ArrayBuffer): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    let idAccion: string | undefined;
    try {
      const conexion = contarMensaje(this.conexion(ws));
      this.guardarConexion(ws, conexion);
      exigirFrecuencia(conexion);
      const json = leerJson(texto);
      idAccion = esquemaIdAccion.safeParse((json as { idAccion?: unknown } | null)?.idAccion).data;
      const mensaje = esquemaMensajeCliente.safeParse(json);
      if (!mensaje.success) throw new Rechazo('mensajeInvalido', 'Mensaje no válido.');
      this.procesar(ws, mensaje.data);
    } catch (error) {
      const rechazo = comoRechazo(error);
      if (!rechazo) registrarError('mensaje', error);
      enviar(ws, {
        t: 'error',
        ...(idAccion && { idAccion }),
        codigo: rechazo?.codigo ?? 'errorInterno',
        mensaje: rechazo?.message ?? MENSAJE_ERROR_INTERNO,
      });
      if (rechazo?.cerrar) {
        // Primero se cierra: con el plan agotado, anotar la desconexión también falla.
        ws.close(CIERRE_RECHAZO, rechazo.codigo);
        this.desconectar(ws);
      }
    }
  }

  override webSocketClose(ws: WebSocket, codigo: number): void {
    this.desconectar(ws, codigo === CIERRE_AL_SALIR);
    // Completa el cierre; si no, la otra parte se queda esperándolo.
    ws.close();
  }

  override webSocketError(ws: WebSocket): void {
    this.desconectar(ws);
  }

  /** `seVa`: ha salido por su cuenta, no es un corte. */
  private desconectar(ws: WebSocket, seVa = false): void {
    const conexion = this.conexion(ws);
    const { jugadorId } = conexion;
    if (!jugadorId) return;
    this.guardarConexion(ws, { ...conexion, jugadorId: null });
    const conectados = this.conectados();
    if (conectados.has(jugadorId)) return;
    this.almacen.marcarDesconexion(jugadorId, Date.now());
    if (seVa) this.renunciarRevancha(jugadorId);
    if (conectados.size === 0) this.aplazarCaducidad(this.almacen.sala()!);
    this.difundirSala();
    this.revisarRevancha();
  }

  private conexion(ws: WebSocket): Conexion {
    return ws.deserializeAttachment() as Conexion;
  }

  private guardarConexion(ws: WebSocket, conexion: Conexion): void {
    ws.serializeAttachment(conexion);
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
        return this.empezar(ws, sala, jugadorId);
      case 'anadirBot':
        return this.anadirBot(sala, jugadorId);
      case 'quitarBot':
        return this.quitarBot(sala, jugadorId, mensaje);
      case 'volver':
        this.anotarActividad(empezada(sala), jugadorId);
        return;
      case 'accion':
        return this.accion(ws, this.anotarActividad(empezada(sala), jugadorId), jugadorId, mensaje);
      case 'diplomacia':
        exigirPartida(sala, mensaje.partida);
        return this.diplomacia(
          ws,
          this.anotarActividad(empezada(sala), jugadorId),
          jugadorId,
          mensaje,
        );
      case 'mensajeRapido':
        exigirPartida(sala, mensaje.partida);
        return this.mensajeRapido(empezada(sala), jugadorId, mensaje);
      case 'revancha':
        return this.revancha(sala, jugadorId, mensaje);
    }
  }

  private unirse(ws: WebSocket, sala: Sala, { apodo, token }: MensajeDe<'unirse'>): void {
    const conexion = this.conexion(ws);
    if (conexion.jugadorId) throw new Rechazo('mensajeInvalido', 'Ya has entrado en esta sala.');

    const jugador = token
      ? this.almacen.jugadores().find((j) => j.token === token)
      : this.ocuparSitio(sala, apodo);
    if (!jugador?.token) {
      // Puede haberse quedado fuera de la revancha: ese sitio ya no vuelve.
      if (sala.fase !== 'esperando') throw partidaEmpezada();
      throw new Rechazo('tokenInvalido', 'Ya no tienes un sitio guardado en esta partida.');
    }

    this.almacen.marcarDesconexion(jugador.id, null);
    // Si se había ido, ha vuelto a tiempo de pensárselo.
    if ('revancha' in jugador && jugador.revancha === 'no') {
      this.almacen.responderRevancha(jugador.id, null);
    }
    this.guardarConexion(ws, { ...conexion, jugadorId: jugador.id });
    enviar(ws, { t: 'bienvenida', jugadorId: jugador.id, token: jugador.token });
    if (!sala.estado) return this.difundirSala();
    if (sala.fase === 'enCurso' && sala.caducaMs !== null) {
      this.almacen.aplazarCaducidad(null);
      this.programarAlarma();
    }
    const actual = this.devolverControl(empezada(sala), jugador.id);
    this.difundirSala();
    if (actual.finTurnoMs === sala.finTurnoMs) this.enviarVista(ws, actual, jugador.id);
    else this.difundirVista(actual);
    this.revisarRevancha();
  }

  private ocuparSitio(sala: Sala, apodo: string): JugadorNuevo {
    if (sala.fase !== 'esperando') throw partidaEmpezada();
    if (this.almacen.jugadores().length >= BALANCE.partida.maxJugadores) {
      const ausente = this.sitiosSinReserva()[0];
      if (!ausente) throw new Rechazo('salaLlena', 'La sala está llena.', true);
      this.almacen.quitarJugador(ausente.id);
    }
    const jugador = { id: idLibre(this.almacen.jugadores()), apodo, esBot: false, token: nuevoToken() };
    this.almacen.anadirJugador(jugador);
    return jugador;
  }

  /** Personas que llevan fuera más tiempo del que se guarda su sitio; primero, la que más. */
  private sitiosSinReserva(): JugadorSala[] {
    const ahora = Date.now();
    return this.ausentes()
      .filter((j) => ahora - j.desconectadoMs! >= RESERVA_SITIO_MS)
      .sort((a, b) => a.desconectadoMs! - b.desconectadoMs!);
  }

  /** Personas sin ninguna conexión, todas con la hora desde la que faltan. */
  private ausentes(): JugadorSala[] {
    const ahora = Date.now();
    const conectados = this.conectados();
    const ausentes = this.almacen.jugadores().filter((j) => !j.esBot && !conectados.has(j.id));
    for (const j of ausentes) {
      // Un reinicio puede cortar conexiones sin avisar: la ausencia cuenta desde que se detecta.
      if (j.desconectadoMs === null) {
        j.desconectadoMs = ahora;
        this.almacen.marcarDesconexion(j.id, ahora);
      }
    }
    return ausentes;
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
    this.almacen.anadirJugador(nuevoBot(jugadores));
    this.difundirSala();
  }

  private quitarBot(sala: Sala, jugadorId: JugadorId, { jugadorId: id }: MensajeDe<'quitarBot'>) {
    this.exigirAnfitrionEsperando(sala, jugadorId);
    if (!this.almacen.jugadores().some((j) => j.id === id && j.esBot)) {
      throw new Rechazo('jugadorDesconocido', 'Ese bot no está en la sala.');
    }
    this.almacen.quitarJugador(id);
    this.difundirSala();
  }

  private empezar(ws: WebSocket, sala: Sala, jugadorId: JugadorId): void {
    this.exigirAnfitrionEsperando(sala, jugadorId);
    const fuera = new Set(this.sitiosSinReserva().map((j) => j.id));
    const jugadores = this.almacen.jugadores().filter((j) => !fuera.has(j.id));
    if (jugadores.length < BALANCE.partida.minJugadores) {
      throw new Rechazo('faltanJugadores', 'Hacen falta al menos 2 jugadores.');
    }
    this.pedirPlaza(
      () => {
        for (const id of fuera) this.almacen.quitarJugador(id);
        this.comenzar(sala, jugadores);
      },
      ({ codigo, message }) => enviar(ws, { t: 'error', codigo, mensaje: message }),
    );
  }

  /**
   * Empieza una partida si el plan gratuito da para otra. Mientras se pregunta no se atiende nada
   * más, así que la sala sigue como estaba.
   */
  private pedirPlaza(empezar: () => void, negar: (motivo: Rechazo) => void): void {
    const aforo = aforoGlobal(this.env);
    if (!aforo) return empezar();
    this.ctx.waitUntil(
      this.ctx.blockConcurrencyWhile(async () => {
        const negativa = await siCabe(aforo.empezar());
        try {
          if (negativa) negar(rechazoDe(negativa));
          else empezar();
        } catch (error) {
          registrarError('inicio de partida', error);
        }
      }),
    );
  }

  /** El contador de partidas abiertas solo sabe lo que le dice cada sala. */
  private avisarAforo(codigo: string, fase: FaseSala | null): void {
    const aforo = aforoGlobal(this.env);
    if (!aforo) return;
    this.ctx.waitUntil(
      aforo
        .anotar(codigo, fase === 'terminada' ? null : fase)
        .catch((error: unknown) => registrarError('aviso al aforo', error)),
    );
  }

  /** Completa los puestos que falten con bots y deja empezado el primer turno. */
  private comenzar(
    sala: Sala,
    reunidos: readonly JugadorNuevo[],
    plazas = plazasNecesarias(reunidos.length),
  ): void {
    const jugadores = [...reunidos];
    while (jugadores.length < plazas) {
      const bot = nuevoBot(jugadores);
      this.almacen.anadirJugador(bot);
      jugadores.push(bot);
    }
    const anterior = sala.estado;
    const resultado = this.motor.crearPartida({
      semilla: nuevaSemilla(),
      participantes: jugadores.map(({ id, apodo, esBot }) => ({
        id,
        apodo,
        esBot,
        color: anterior?.jugadores.find((j) => j.id === id)?.color,
      })),
      repartoAnterior: anterior?.reparto,
    });
    // La versión sigue subiendo: una acción de la partida anterior siempre llega con una antigua.
    this.cambiarPartida({ ...sala, partida: sala.partida + 1, estado: null }, resultado, {
      subeVersion: true,
    });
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
      enviar(ws, {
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
    this.cambiarPartida(sala, resultado, {
      subeVersion: !esPrivada(operacion),
      autor: { jugadorId, idAccion },
    });
    if (operacion.tipo === 'proponer') this.negociarBots(operacion.para);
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
      enviar(ws, {
        t: 'eventos',
        partida: sala.partida,
        version: sala.version,
        eventos: [evento],
      });
    }
  }

  // ---------- Revancha ----------

  private revancha(sala: Sala, jugadorId: JugadorId, { partida }: MensajeDe<'revancha'>): void {
    // El segundo toque de un doble clic, que llega cuando ya se está jugando la siguiente.
    if (sala.fase !== 'terminada' || partida !== sala.partida) return;
    this.almacen.responderRevancha(jugadorId, 'si');
    if (this.almacen.limiteRevancha() === null) {
      this.almacen.ponerLimiteRevancha(Date.now() + LIMITES.esperaRevanchaMs);
    }
    this.difundirSala();
    this.revisarRevancha();
  }

  /** Ha dejado la sala: no hay que esperar su respuesta y, si había aceptado, ya no cuenta. */
  private renunciarRevancha(id: JugadorId): void {
    if (this.almacen.sala()!.fase !== 'terminada') return;
    this.almacen.responderRevancha(id, 'no');
    if (this.almacen.jugadores().every((j) => j.revancha !== 'si')) {
      this.almacen.ponerLimiteRevancha(null);
    }
  }

  /** Cuándo empieza la revancha si no contesta nadie más, o null si nadie la ha pedido. */
  private horaRevancha(): number | null {
    const limiteMs = this.almacen.limiteRevancha();
    if (limiteMs === null) return null;
    const conectados = this.conectados();
    const ausentes = this.ausentes();
    const personas = this.almacen.jugadores().filter((j) => !j.esBot);
    const falta = personas.some((j) => j.revancha === null && conectados.has(j.id));
    const hayAlguien = personas.some((j) => j.revancha === 'si' && conectados.has(j.id));
    if (falta || !hayAlguien) return limiteMs;
    const vueltas = ausentes
      .filter((j) => j.revancha === null)
      .map((j) => j.desconectadoMs! + RECARGA_MS);
    return Math.min(limiteMs, Math.max(0, ...vueltas));
  }

  /** Empieza la revancha si ya es su hora; si no, deja puesto el temporizador. */
  private revisarRevancha(): void {
    const hora = this.horaRevancha();
    if (hora === null || Date.now() < hora) return this.programarAlarma();
    this.pedirPlaza(
      () => {
        this.empezarRevancha(this.almacen.sala()!);
        this.programarAlarma();
      },
      (motivo) => {
        this.olvidarRevancha();
        this.programarAlarma();
        for (const { ws } of this.unidos()) {
          enviar(ws, { t: 'error', codigo: motivo.codigo, mensaje: motivo.message });
        }
      },
    );
  }

  private olvidarRevancha(): void {
    for (const { id } of this.almacen.jugadores()) this.almacen.responderRevancha(id, null);
    this.almacen.ponerLimiteRevancha(null);
    this.difundirSala();
  }

  /**
   * Otra partida en la misma sala, con los mismos puestos. Quien ha aceptado conserva el suyo, y
   * los demás los ocupan bots.
   */
  private empezarRevancha(sala: Sala): void {
    const conectados = this.conectados();
    const jugadores = this.almacen.jugadores();
    const siguen = jugadores.filter((j) => j.esBot || j.revancha === 'si');
    if (!siguen.some((j) => conectados.has(j.id))) {
      // La han pedido, pero ya no queda nadie para jugarla.
      return this.olvidarRevancha();
    }
    const fuera = new Set(jugadores.filter((j) => !siguen.includes(j)).map((j) => j.id));
    const { codigo, message } = partidaEmpezada();
    for (const { ws, jugadorId } of this.unidos()) {
      if (!fuera.has(jugadorId)) continue;
      this.guardarConexion(ws, { ...this.conexion(ws), jugadorId: null });
      enviar(ws, { t: 'error', codigo, mensaje: message });
      ws.close(CIERRE_RECHAZO, codigo);
    }
    for (const id of fuera) this.almacen.quitarJugador(id);
    this.almacen.reiniciarJugadores();
    this.comenzar(sala, siguen, segunJugadores(jugadores.length));
  }

  // ---------- Partida ----------

  /** Único camino por el que cambia una partida: primero se guarda y después se envía. */
  private cambiarPartida(
    sala: Sala,
    { estado, eventos }: Exito,
    cambio: { subeVersion: boolean; autor?: { jugadorId: JugadorId; idAccion: string } },
  ): void {
    const mismoTurno = sala.estado?.turno.numero === estado.turno.numero;
    const terminada = estado.fase === 'terminada';
    const ahora = Date.now();
    const nueva: SalaEmpezada = {
      ...sala,
      fase: estado.fase,
      version: sala.version + (cambio.subeVersion ? 1 : 0),
      finTurnoMs: terminada
        ? null
        : mismoTurno
          ? sala.finTurnoMs
          : ahora + BALANCE.turno.duracionMs,
      pasoBotMs: terminada
        ? null
        : mismoTurno
          ? sala.pasoBotMs
          : this.juegaBot(estado.turno.jugadorId)
            ? ahora + LIMITES.pausaBotMs
            : null,
      caducaMs: terminada ? ahora + CADUCIDAD_MS.terminada : this.caducidadEnCurso(sala, ahora),
      estado,
    };
    this.almacen.guardarPartida(nueva, cambio.autor);
    this.programarAlarma();

    if (nueva.fase !== sala.fase) {
      this.avisarAforo(sala.codigo, nueva.fase);
      this.difundirSala();
    }
    for (const { ws, jugadorId } of this.unidos()) {
      const suyos = this.motor.eventosPara(eventos, jugadorId);
      const esAutor = jugadorId === cambio.autor?.jugadorId;
      // A los demás no se les envía nada: hasta una vista igual delataría que hay una propuesta.
      if (!cambio.subeVersion && !esAutor && suyos.length === 0) continue;
      if (suyos.length > 0) {
        enviar(ws, {
          t: 'eventos',
          partida: nueva.partida,
          version: nueva.version,
          eventos: suyos,
        });
      }
      this.enviarVista(ws, nueva, jugadorId, esAutor ? cambio.autor?.idAccion : undefined);
    }
    if (!mismoTurno && !terminada) this.negociarBots(estado.turno.jugadorId);
  }

  // ---------- Ausencias ----------

  /** Ha hecho algo: no está ausente. Si jugaba un bot en su lugar, recupera el control. */
  private anotarActividad(sala: SalaEmpezada, id: JugadorId): SalaEmpezada {
    const { fase, turno } = sala.estado;
    const { ultimoTurnoActivo, sustituido } = this.jugador(id);
    if (fase === 'terminada' || (ultimoTurnoActivo === turno.numero && !sustituido)) return sala;
    this.almacen.anotarActividad(id, turno.numero);
    if (!sustituido) return sala;
    const actual = this.devolverControl(sala, id);
    this.difundirSala();
    if (actual.finTurnoMs !== sala.finTurnoMs) this.difundirVista(actual);
    return actual;
  }

  /** No hace nada si ya lo tiene. Quien llama avisa a los demás. */
  private devolverControl(sala: SalaEmpezada, id: JugadorId): SalaEmpezada {
    if (!this.jugador(id).sustituido) return sala;
    const enSuTurno = sala.finTurnoMs !== null && sala.estado.turno.jugadorId === id;
    const actual = enSuTurno
      ? {
          ...sala,
          finTurnoMs: Math.max(sala.finTurnoMs!, Date.now() + MINIMO_AL_VOLVER_MS),
          pasoBotMs: null,
        }
      : sala;
    this.almacen.devolverControl(id, actual);
    this.programarAlarma();
    return actual;
  }

  /** A alguien se le ha agotado el tiempo. Devuelve true si a partir de ahora juega un bot. */
  private anotarTurnoAgotado({ jugadorId, numero }: EstadoPartida['turno']): boolean {
    const jugador = this.jugador(jugadorId);
    if (jugador.esBot || jugador.sustituido || jugador.ultimoTurnoActivo === numero) return false;
    const sustituir = jugador.turnosSinActuar + 1 >= BALANCE.turno.turnosAusenteHastaBot;
    this.almacen.anotarTurnoSinActuar(jugadorId, sustituir);
    return sustituir;
  }

  // ---------- Bots ----------

  private jugador(id: JugadorId): JugadorSala {
    return this.almacen.jugadores().find((j) => j.id === id)!;
  }

  /** Es un bot o una persona ausente. */
  private juegaBot(id: JugadorId): boolean {
    const { esBot, sustituido } = this.jugador(id);
    return esBot || sustituido;
  }

  /**
   * Hace la siguiente acción del bot que tiene el turno, si ya es su hora. Cada acción aplaza la
   * hora de la siguiente, así que repetir la alarma no la duplica.
   */
  private pasoBot(sala: Sala): boolean {
    if (!sala.estado || sala.pasoBotMs === null || Date.now() < sala.pasoBotMs) return false;
    const { jugadorId } = sala.estado.turno;
    const resultado =
      this.accionBot(sala.estado, jugadorId) ?? this.terminarTurno(sala.estado, jugadorId);
    this.cambiarPartida({ ...sala, pasoBotMs: Date.now() + LIMITES.pausaBotMs }, resultado, {
      subeVersion: true,
    });
    return true;
  }

  /** null si el bot falla: un error suyo le cuesta el turno, pero no para la partida. */
  private accionBot(estado: EstadoPartida, jugadorId: JugadorId): Exito | null {
    try {
      const accion: Accion = esquemaAccion.parse(
        this.motor.elegirAccionBot(this.motor.vistaPara(estado, jugadorId), estado.semilla),
      );
      return exito(this.motor.aplicarAccion(estado, jugadorId, accion));
    } catch (error) {
      registrarError('acción de un bot', error);
      return null;
    }
  }

  /**
   * Deja que un bot proponga o responda. Si propone algo a otro bot, a continuación se pregunta
   * también a ese.
   */
  private negociarBots(primero: JugadorId): void {
    const pendientes = [primero];
    try {
      for (let i = 0; i < TOPE_DIPLOMACIA_BOTS; i++) {
        const id = pendientes[0];
        if (!id) return;
        const sala = empezada(this.almacen.sala()!);
        const operacion = this.juegaBot(id)
          ? this.motor.elegirDiplomaciaBot(
              this.motor.vistaPara(sala.estado, id),
              sala.estado.semilla,
            )
          : null;
        if (!operacion) {
          pendientes.shift();
          continue;
        }
        const resultado = exito(this.motor.aplicarDiplomacia(sala.estado, id, operacion));
        this.cambiarPartida(sala, resultado, { subeVersion: !esPrivada(operacion) });
        if (operacion.tipo === 'proponer' && !pendientes.includes(operacion.para)) {
          pendientes.push(operacion.para);
        }
      }
    } catch (error) {
      registrarError('diplomacia de un bot', error);
    }
  }

  // ---------- Temporizador ----------

  /**
   * Solo hay una alarma por partida: se pone a la primera hora pendiente de las guardadas. Va en
   * el mismo guardado que la partida porque no hay ninguna espera entre los dos.
   */
  private programarAlarma(): void {
    const horas = [this.almacen.proximaHora(), this.horaRevancha()].filter((h) => h !== null);
    const cuando = horas.length > 0 ? Math.min(...horas) : null;
    if (cuando === this.alarmaMs) return;
    this.alarmaMs = cuando;
    this.ctx.waitUntil(
      cuando === null ? this.ctx.storage.deleteAlarm() : this.ctx.storage.setAlarm(cuando),
    );
  }

  /**
   * Las horas guardadas deciden, no la alarma: si se ejecuta dos veces, la segunda no encuentra
   * nada pendiente y solo vuelve a programarse.
   */
  override async alarm(): Promise<void> {
    const sala = this.almacen.sala();
    this.alarmaMs = undefined;
    if (!sala) return;
    if (this.haCaducado(sala)) return this.borrar(sala.codigo);
    if (!this.vencerTurno(sala)) this.pasoBot(sala);
    this.revisarRevancha();
  }

  // ---------- Caducidad ----------

  /** Mientras haya alguien no caduca. Si se han ido todos, sigue el plazo que ya corría. */
  private caducidadEnCurso({ fase, caducaMs }: Sala, ahora: number): number | null {
    if (this.conectados().size > 0) return null;
    return (fase === 'enCurso' ? caducaMs : null) ?? ahora + CADUCIDAD_MS.enCurso;
  }

  private aplazarCaducidad({ fase }: Sala): void {
    this.almacen.aplazarCaducidad(Date.now() + CADUCIDAD_MS[fase]);
    this.programarAlarma();
  }

  private haCaducado(sala: Sala): boolean {
    if (sala.caducaMs === null || Date.now() < sala.caducaMs) return false;
    // Un reinicio puede cortar conexiones sin avisar: a esas personas se les da el plazo entero.
    const vacia =
      this.conectados().size === 0 &&
      this.almacen.jugadores().every((j) => j.esBot || j.desconectadoMs !== null);
    if (vacia) return true;
    this.ausentes();
    this.aplazarCaducidad(sala);
    return false;
  }

  private async borrar(codigoSala: string): Promise<void> {
    const { codigo, message } = salaInexistente();
    // Quien abrió la conexión y no llegó a entrar.
    for (const ws of this.ctx.getWebSockets()) {
      enviar(ws, { t: 'error', codigo, mensaje: message });
      ws.close(CIERRE_RECHAZO, codigo);
    }
    this.avisarAforo(codigoSala, null);
    await this.almacen.borrar();
  }

  /** Termina el turno en curso si se ha agotado su tiempo. */
  private vencerTurno(sala: Sala): boolean {
    if (!sala.estado || sala.finTurnoMs === null || Date.now() < sala.finTurnoMs) return false;
    const resultado = this.terminarTurno(sala.estado, sala.estado.turno.jugadorId);
    const sustituido = this.anotarTurnoAgotado(sala.estado.turno);
    this.cambiarPartida(sala, resultado, { subeVersion: true });
    if (sustituido) this.difundirSala();
    return true;
  }

  private terminarTurno(estado: EstadoPartida, jugadorId: JugadorId): Exito {
    const resultado = this.motor.aplicarAccion(estado, jugadorId, { tipo: 'terminarTurno' });
    if (!resultado.ok) throw new Error(`No se puede terminar el turno: ${resultado.error.codigo}`);
    return resultado;
  }

  // ---------- Envíos ----------

  private difundirSala(): void {
    const sala = this.almacen.sala();
    const unidos = this.unidos();
    if (!sala || unidos.length === 0) return;
    const jugadores = this.almacen.jugadores();
    const conectados = this.conectados();
    const limiteMs = this.almacen.limiteRevancha();
    const aceptan = jugadores.filter((j) => j.revancha === 'si');
    const mensaje: MensajeServidor = {
      t: 'sala',
      codigo: sala.codigo,
      tipo: sala.tipo,
      fase: sala.fase,
      anfitrion: this.anfitrion(jugadores),
      participantes: jugadores.map(({ id, apodo, esBot, sustituido }) => ({
        id,
        apodo,
        esBot,
        conectado: esBot || conectados.has(id),
        sustituidoPorBot: sustituido && sala.fase === 'enCurso',
      })),
      revancha: limiteMs === null ? null : { aceptan: aceptan.map((j) => j.id), limiteMs },
    };
    for (const { ws } of unidos) enviar(ws, mensaje);
  }

  private difundirVista(sala: SalaEmpezada): void {
    for (const { ws, jugadorId } of this.unidos()) this.enviarVista(ws, sala, jugadorId);
  }

  private enviarVista(
    ws: WebSocket,
    sala: SalaEmpezada,
    jugadorId: JugadorId,
    idAccion?: string,
  ): void {
    enviar(ws, {
      t: 'vista',
      partida: sala.partida,
      version: sala.version,
      vista: this.motor.vistaPara(sala.estado, jugadorId),
      finTurnoMs: sala.finTurnoMs,
      ahoraMs: Date.now(),
      ...(idAccion && { idAccion }),
    });
  }
}

function idLibre(ocupados: readonly JugadorNuevo[]): JugadorId {
  return IDS.find((id) => !ocupados.some((j) => j.id === id))!;
}

function nuevoBot(sentados: readonly JugadorNuevo[]): JugadorNuevo {
  const apodo = APODOS_BOT.find((a) => !sentados.some((j) => j.apodo === a))!;
  return { id: idLibre(sentados), apodo, esBot: true, token: null };
}

/** Proponer y rechazar no cambian nada para quien está jugando su turno. */
function esPrivada(operacion: OperacionDiplomatica): boolean {
  return operacion.tipo === 'proponer' || (operacion.tipo === 'responder' && !operacion.aceptar);
}

const partidaEmpezada = () => new Rechazo('partidaEmpezada', 'La partida ya ha empezado.', true);

/** Rechaza lo que se decidió mirando la partida anterior de la sala. */
function exigirPartida(sala: Sala, partida: number): void {
  if (partida !== sala.partida) {
    throw new Rechazo('versionAntigua', 'Esa orden era de la partida anterior.');
  }
}

function empezada(sala: Sala): SalaEmpezada {
  if (!sala.estado) throw new Rechazo('partidaNoEmpezada', 'La partida aún no ha empezado.');
  return { ...sala, estado: sala.estado };
}

function exito(resultado: ResultadoMotor): Exito {
  if (!resultado.ok) throw new Rechazo(resultado.error.codigo, resultado.error.mensaje);
  return resultado;
}

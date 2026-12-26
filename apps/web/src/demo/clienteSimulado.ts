import { motor } from '@fronteras/engine';
import {
  BALANCE,
  LIMITES,
  type Accion,
  type CodigoError,
  type EstadoPartida,
  type JugadorId,
  type OperacionDiplomatica,
  type ResultadoMotor,
  type TipoMensajeRapido,
} from '@fronteras/shared';
import {
  ESTADO_INICIAL,
  type ClientePartida,
  type EstadoCliente,
  type Sala,
} from '../red/tipos';
import type { Escenario } from './escenarios';

const RETRASO_MS = 250;
const YO: JugadorId = 'j1';

/**
 * Hace de servidor dentro de la página, con las reglas de verdad. Con `autonomo`, los demás juegan
 * sus turnos y responden a las propuestas como si fueran bots.
 */
export class ClienteSimulado implements ClientePartida {
  #estado: EstadoCliente;
  #partida: EstadoPartida | null;
  readonly #autonomo: boolean;
  readonly #oyentes = new Set<() => void>();
  readonly #esperas = new Set<ReturnType<typeof setTimeout>>();
  #id = 1;

  constructor(escenario: Escenario, { autonomo = false } = {}) {
    this.#partida = structuredClone(escenario.partida);
    this.#autonomo = autonomo;
    this.#estado = {
      ...ESTADO_INICIAL,
      conexion: 'conectado',
      jugadorId: YO,
      sala: escenario.sala,
      vista: this.#partida && motor.vistaPara(this.#partida, YO),
      partida: 1,
      version: 1,
      finTurnoMs:
        this.#partida?.fase === 'enCurso' ? Date.now() + escenario.segundos * 1000 : null,
      cronica: escenario.eventos.map((evento) => ({ id: this.#id++, evento })),
    };
  }

  iniciar = () => this.#seguirConBots();
  detener = () => {
    for (const espera of this.#esperas) clearTimeout(espera);
    this.#esperas.clear();
  };

  suscribir = (alCambiar: () => void) => {
    this.#oyentes.add(alCambiar);
    return () => void this.#oyentes.delete(alCambiar);
  };
  estado = () => this.#estado;
  descartarAviso = () => this.#cambiar({ aviso: null });

  /** Para ver cómo se comporta la pantalla sin conexión. */
  alternarConexion = () =>
    this.#cambiar(
      this.#estado.conexion === 'conectado'
        ? { conexion: 'reconectando', fallos: 1 }
        : { conexion: 'conectado', fallos: 0 },
    );

  avisar = (mensaje: string, codigo: CodigoError | null = null) =>
    this.#cambiar({ aviso: { id: this.#id++, codigo, mensaje } });

  accion = (accion: Accion): boolean =>
    this.#responder('accion', (partida) => motor.aplicarAccion(partida, YO, accion));

  diplomacia = (operacion: OperacionDiplomatica): boolean =>
    this.#responder('diplomacia', (partida) => motor.aplicarDiplomacia(partida, YO, operacion));

  mensajeRapido = (tipo: TipoMensajeRapido, destino?: JugadorId): boolean => {
    const evento = { tipo: 'mensajeRapido', de: YO, mensaje: tipo, destino: destino ?? null } as const;
    this.#cambiar({ cronica: [...this.#estado.cronica, { id: this.#id++, evento }] });
    return true;
  };

  anadirBot = (): boolean =>
    this.#cambiarSala((participantes) => {
      const n = [1, 2, 3, 4].find((i) => !participantes.some((p) => p.id === `j${i}`));
      if (!n) return participantes;
      const bot = { esBot: true, conectado: true, sustituidoPorBot: false };
      return [...participantes, { id: `j${n}`, apodo: `Bot ${n}`, ...bot }];
    });

  quitarBot = (jugadorId: JugadorId): boolean =>
    this.#cambiarSala((participantes) => participantes.filter((p) => p.id !== jugadorId));

  volver = (): boolean =>
    this.#cambiarSala((participantes) =>
      participantes.map((p) => (p.id === YO ? { ...p, sustituidoPorBot: false } : p)),
    );

  /** Solo enseña quién la quiere: no llega a empezar otra partida. */
  revancha = (): boolean => {
    const { sala } = this.#estado;
    if (!sala) return false;
    const limiteMs = sala.revancha?.limiteMs ?? Date.now() + LIMITES.esperaRevanchaMs;
    const aceptan = [...(sala.revancha?.aceptan ?? []), YO];
    this.#cambiar({ sala: { ...sala, revancha: { aceptan, limiteMs } } });
    return true;
  };

  empezar = (): boolean => {
    this.avisar('En la demostración, elige otro escenario para ver la partida.');
    return true;
  };

  #cambiarSala(cambio: (participantes: Sala['participantes']) => Sala['participantes']): boolean {
    const { sala } = this.#estado;
    if (!sala) return false;
    this.#cambiar({ sala: { ...sala, participantes: cambio(sala.participantes) } });
    return true;
  }

  #responder(
    canal: 'accion' | 'diplomacia',
    operar: (partida: EstadoPartida) => ResultadoMotor,
  ): boolean {
    if (this.#estado.pendiente[canal]) return false;
    this.#cambiar({ pendiente: { ...this.#estado.pendiente, [canal]: 'demo-0001' } });
    this.#esperar(RETRASO_MS, () => {
      const hecho = this.#partida && this.#aplicar(operar(this.#partida));
      this.#cambiar({
        pendiente: { ...this.#estado.pendiente, [canal]: null },
        ...(hecho && canal === 'accion' && { cumplidas: this.#estado.cumplidas + 1 }),
      });
      if (this.#autonomo) for (const j of this.#partida?.jugadores ?? []) this.#negociar(j.id);
      this.#seguirConBots();
    });
    return true;
  }

  #aplicar(resultado: ResultadoMotor): boolean {
    if (!resultado.ok) {
      this.avisar(resultado.error.mensaje, resultado.error.codigo);
      return false;
    }
    const anterior = this.#partida?.turno.numero;
    this.#partida = resultado.estado;
    const nuevas = motor
      .eventosPara(resultado.eventos, YO)
      .map((evento) => ({ id: this.#id++, evento }));
    this.#cambiar({
      vista: motor.vistaPara(this.#partida, YO),
      version: this.#estado.version + 1,
      cronica: [...this.#estado.cronica, ...nuevas],
      ...(anterior !== this.#partida.turno.numero && {
        finTurnoMs: Date.now() + BALANCE.turno.duracionMs,
      }),
    });
    return true;
  }

  #negociar(id: JugadorId): void {
    if (id === YO || !this.#partida) return;
    const operacion = motor.elegirDiplomaciaBot(
      motor.vistaPara(this.#partida, id),
      this.#partida.semilla,
    );
    if (operacion) this.#aplicar(motor.aplicarDiplomacia(this.#partida, id, operacion));
  }

  #seguirConBots(): void {
    const activo = this.#partida?.turno.jugadorId;
    if (!this.#autonomo || !activo || activo === YO || this.#partida?.fase !== 'enCurso') return;
    this.#esperar(LIMITES.pausaBotMs, () => {
      if (!this.#partida || this.#partida.turno.jugadorId !== activo) return;
      this.#negociar(activo);
      const accion = motor.elegirAccionBot(
        motor.vistaPara(this.#partida, activo),
        this.#partida.semilla,
      );
      this.#aplicar(motor.aplicarAccion(this.#partida, activo, accion));
      this.#seguirConBots();
    });
  }

  #esperar(ms: number, hacer: () => void): void {
    const espera = setTimeout(() => {
      this.#esperas.delete(espera);
      hacer();
    }, ms);
    this.#esperas.add(espera);
  }

  #cambiar(cambios: Partial<EstadoCliente>): void {
    this.#estado = { ...this.#estado, ...cambios };
    for (const avisar of this.#oyentes) avisar();
  }
}

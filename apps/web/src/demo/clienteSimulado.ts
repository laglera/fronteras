import { BALANCE } from '@fronteras/shared';
import type {
  Accion,
  Evento,
  JugadorId,
  OperacionDiplomatica,
  Pacto,
  TipoMensajeRapido,
  VistaPartida,
} from '@fronteras/shared';
import { ESTADO_INICIAL, type ClientePartida, type EstadoCliente } from '../red/tipos';
import type { Escenario } from './escenarios';

const RETRASO_MS = 250;

/** Partida de mentira: contesta a las órdenes con cambios sencillos, sin reglas del juego. */
export class ClienteSimulado implements ClientePartida {
  #estado: EstadoCliente;
  readonly #oyentes = new Set<() => void>();
  #id = 1;

  constructor(escenario: Escenario) {
    this.#estado = {
      ...ESTADO_INICIAL,
      conexion: 'conectado',
      jugadorId: 'j1',
      sala: escenario.sala,
      vista: escenario.vista,
      version: 1,
      finTurnoMs: escenario.vista?.fase === 'enCurso' ? Date.now() + escenario.segundos * 1000 : null,
      cronica: escenario.eventos.map((evento) => ({ id: this.#id++, evento })),
    };
  }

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

  avisar = (mensaje: string) =>
    this.#cambiar({ aviso: { id: this.#id++, codigo: null, mensaje } });

  accion = (accion: Accion): boolean => {
    if (this.#estado.pendiente.accion) return false;
    return this.#responder('accion', (vista) => this.#aplicar(vista, accion));
  };

  diplomacia = (operacion: OperacionDiplomatica): boolean => {
    if (this.#estado.pendiente.diplomacia) return false;
    return this.#responder('diplomacia', (vista) => this.#negociar(vista, operacion));
  };

  mensajeRapido = (tipo: TipoMensajeRapido, destino?: JugadorId): boolean => {
    this.#anotar({ tipo: 'mensajeRapido', de: 'j1', mensaje: tipo, destino: destino ?? null });
    return true;
  };

  anadirBot = (): boolean => {
    const { sala } = this.#estado;
    if (!sala) return false;
    const n = [1, 2, 3, 4].find((i) => !sala.participantes.some((p) => p.id === `j${i}`));
    if (!n) return false;
    const bot = { id: `j${n}`, apodo: `Bot ${n}`, esBot: true, conectado: true, sustituidoPorBot: false };
    this.#cambiar({ sala: { ...sala, participantes: [...sala.participantes, bot] } });
    return true;
  };

  quitarBot = (jugadorId: JugadorId): boolean => {
    const { sala } = this.#estado;
    if (!sala) return false;
    const participantes = sala.participantes.filter((p) => p.id !== jugadorId);
    this.#cambiar({ sala: { ...sala, participantes } });
    return true;
  };

  volver = (): boolean => {
    const { sala } = this.#estado;
    if (!sala) return false;
    const participantes = sala.participantes.map((p) =>
      p.id === 'j1' ? { ...p, sustituidoPorBot: false } : p,
    );
    this.#cambiar({ sala: { ...sala, participantes } });
    return true;
  };

  empezar = (): boolean => {
    this.avisar('En la demostración, elige otro escenario para ver la partida.');
    return true;
  };

  #responder(canal: 'accion' | 'diplomacia', operar: (vista: VistaPartida) => Evento[]): boolean {
    const { pendiente } = this.#estado;
    this.#cambiar({ pendiente: { ...pendiente, [canal]: 'demo-0001' } });
    setTimeout(() => {
      const vista = structuredClone(this.#estado.vista);
      if (!vista) return;
      const eventos = operar(vista);
      this.#cambiar({
        vista,
        version: this.#estado.version + 1,
        pendiente: { ...this.#estado.pendiente, [canal]: null },
      });
      this.#anotar(...eventos);
    }, RETRASO_MS);
    return true;
  }

  #aplicar(vista: VistaPartida, accion: Accion): Evento[] {
    const yo = vista.jugadores[0]!;
    switch (accion.tipo) {
      case 'reclutar':
        vista.territorios[accion.territorio].tropas += accion.tropas;
        yo.oro = Math.max(0, yo.oro - 2 * accion.tropas);
        return [{ ...accion, tipo: 'reclutamiento', jugadorId: 'j1' }];
      case 'fortificar': {
        const nivel = ++vista.territorios[accion.territorio].fortificacion;
        yo.oro = Math.max(0, yo.oro - 6);
        return [{ tipo: 'fortificacion', jugadorId: 'j1', territorio: accion.territorio, nivel }];
      }
      case 'mover':
        vista.territorios[accion.origen].tropas -= accion.tropas;
        vista.territorios[accion.destino].tropas += accion.tropas;
        vista.territorios[accion.destino].agotadas += accion.tropas;
        return [{ ...accion, tipo: 'movimiento', jugadorId: 'j1' }];
      case 'atacar': {
        const origen = vista.territorios[accion.origen];
        const destino = vista.territorios[accion.destino];
        const quedan = Math.max(0, accion.tropas - destino.tropas);
        const conquista = quedan >= destino.guarnicion;
        const defensor = destino.dueno;
        const tropasDefensoras = destino.tropas;
        origen.tropas -= accion.tropas;
        if (conquista) {
          Object.assign(destino, { dueno: 'j1', tropas: quedan, agotadas: quedan, lealtad: 40, conSuministro: true });
          yo.numTerritorios += 1;
        } else {
          destino.tropas = 0;
          origen.tropas += quedan;
          origen.agotadas += quedan;
        }
        return [
          {
            tipo: 'combate',
            informe: {
              atacante: 'j1',
              defensor,
              origen: accion.origen,
              destino: accion.destino,
              enviadas: accion.tropas,
              ataque: accion.tropas,
              defensa: tropasDefensoras,
              tropasDefensoras,
              milicia: 1,
              apoyoAliado: 0,
              guarnicionNecesaria: destino.guarnicion,
              resultado: conquista ? 'conquista' : 'victoriaSinOcupacion',
              bajasAtacante: accion.tropas - quedan,
              bajasDefensor: tropasDefensoras,
              supervivientes: quedan,
            },
          },
        ];
      }
      case 'terminarTurno':
        vista.turno = { jugadorId: 'j2', numero: vista.turno.numero + 1 };
        this.#estado = { ...this.#estado, finTurnoMs: Date.now() + 60_000 };
        return [
          { tipo: 'turnoTerminado', jugadorId: 'j1' },
          { tipo: 'turnoIniciado', jugadorId: 'j2', ronda: vista.ronda, oro: 9, comida: 4 },
        ];
    }
  }

  #negociar(vista: VistaPartida, operacion: OperacionDiplomatica): Evento[] {
    switch (operacion.tipo) {
      case 'proponer': {
        const propuesta = {
          id: `q${this.#id++}`,
          tipo: operacion.pacto,
          de: 'j1',
          para: operacion.para,
          caducaConTurnos: 9,
        };
        vista.propuestas.push(propuesta);
        return [{ tipo: 'pactoPropuesto', propuesta }];
      }
      case 'responder': {
        const propuesta = vista.propuestas.find((p) => p.id === operacion.propuestaId);
        vista.propuestas = vista.propuestas.filter((p) => p !== propuesta);
        if (!propuesta) return [];
        if (!operacion.aceptar) return [{ tipo: 'pactoRechazado', propuesta }];
        const pacto: Pacto = {
          id: `p${this.#id++}`,
          tipo: propuesta.tipo,
          jugadores: [propuesta.de, propuesta.para],
          hastaRonda: vista.ronda + BALANCE.pactos.rondasExtra[propuesta.tipo],
          canceladoPor: null,
        };
        vista.pactos.push(pacto);
        return [{ tipo: 'pactoFirmado', pacto }];
      }
      case 'cancelar': {
        const pacto = vista.pactos.find((p) => p.id === operacion.pactoId);
        if (!pacto) return [];
        pacto.canceladoPor = 'j1';
        pacto.hastaRonda = vista.ronda + 1;
        return [{ tipo: 'pactoCancelado', pacto, por: 'j1' }];
      }
      case 'traicionar': {
        const pacto = vista.pactos.find((p) => p.id === operacion.pactoId);
        if (!pacto) return [];
        vista.pactos = vista.pactos.filter((p) => p !== pacto);
        vista.jugadores[0]!.sinPactosHastaRonda = vista.ronda + 2;
        for (const t of Object.values(vista.territorios))
          if (t.dueno === 'j1') t.lealtad = Math.max(0, t.lealtad - 25);
        return [{ tipo: 'pactoTraicionado', pacto, por: 'j1' }];
      }
    }
  }

  #anotar(...eventos: Evento[]): void {
    const nuevas = eventos.map((evento) => ({ id: this.#id++, evento }));
    this.#cambiar({ cronica: [...this.#estado.cronica, ...nuevas] });
  }

  #cambiar(cambios: Partial<EstadoCliente>): void {
    this.#estado = { ...this.#estado, ...cambios };
    for (const avisar of this.#oyentes) avisar();
  }
}

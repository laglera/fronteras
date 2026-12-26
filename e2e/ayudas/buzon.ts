import {
  esquemaMensajeServidor,
  type Evento,
  type JugadorId,
  type MensajeServidor,
  type VistaPartida,
} from '@fronteras/shared';
import { expect } from '@playwright/test';

type MensajeDe<T extends MensajeServidor['t']> = Extract<MensajeServidor, { t: T }>;

const NOMBRES_INTERNOS = /"(semilla|siguienteId)"/;

/** Lo que recibe un jugador del servidor, venga de una página o de una conexión propia. */
export class Buzon {
  readonly mensajes: MensajeServidor[] = [];
  /** Datos que ningún jugador debería haber recibido. */
  readonly fugas: string[] = [];
  readonly tokens = new Set<string>();
  vistaActual: MensajeDe<'vista'> | null = null;
  sala: MensajeDe<'sala'> | null = null;
  jugadorId: JugadorId | null = null;
  readonly #oyentes = new Set<() => void>();

  constructor(readonly nombre: string) {}

  get vista(): VistaPartida {
    if (!this.vistaActual) throw new Error(`${this.nombre} aún no ha recibido ninguna vista.`);
    return this.vistaActual.vista;
  }

  get version(): number {
    return this.vistaActual?.version ?? -1;
  }

  /** Cuántas partidas lleva la sala. */
  get partida(): number {
    return this.vistaActual?.partida ?? 0;
  }

  /** Es su turno y la partida sigue. */
  get leToca(): boolean {
    const v = this.vistaActual?.vista;
    return v !== undefined && v.fase === 'enCurso' && v.turno.jugadorId === v.yo;
  }

  get terminada(): boolean {
    return this.vistaActual?.vista.fase === 'terminada';
  }

  /** Lo que ha contado el servidor desde una posición de `mensajes`. */
  eventos(desde = 0): Evento[] {
    return this.mensajes.slice(desde).flatMap((m) => (m.t === 'eventos' ? m.eventos : []));
  }

  errores(desde = 0): MensajeDe<'error'>[] {
    return this.mensajes.slice(desde).filter((m) => m.t === 'error');
  }

  /** Al cambiar de sala, lo de la anterior no cuenta. */
  olvidarPartida(): void {
    this.vistaActual = null;
    this.sala = null;
    this.jugadorId = null;
  }

  protected recibir(texto: string): void {
    if (texto === 'pong') return;
    const leido = esquemaMensajeServidor.safeParse(JSON.parse(texto));
    if (!leido.success) {
      this.fugas.push(`Mensaje fuera del contrato: ${leido.error.message}`);
      return;
    }
    const mensaje = leido.data;
    this.#vigilar(mensaje, texto);
    this.mensajes.push(mensaje);
    if (mensaje.t === 'bienvenida') {
      this.jugadorId = mensaje.jugadorId;
      this.tokens.add(mensaje.token);
    }
    if (mensaje.t === 'vista') this.vistaActual = mensaje;
    if (mensaje.t === 'sala') this.sala = mensaje;
    for (const avisar of [...this.#oyentes]) avisar();
  }

  #vigilar(mensaje: MensajeServidor, texto: string): void {
    if (NOMBRES_INTERNOS.test(texto)) this.fugas.push(`Datos internos en un mensaje ${mensaje.t}`);
    if (mensaje.t !== 'bienvenida' && texto.includes('"token"')) {
      this.fugas.push(`Un token en un mensaje ${mensaje.t}`);
    }
    const propuestas =
      mensaje.t === 'vista'
        ? mensaje.vista.propuestas
        : mensaje.t === 'eventos'
          ? mensaje.eventos.flatMap((e) => ('propuesta' in e ? [e.propuesta] : []))
          : [];
    for (const p of propuestas) {
      if (p.de !== this.jugadorId && p.para !== this.jugadorId) {
        this.fugas.push(`${this.nombre} ha visto una propuesta de ${p.de} para ${p.para}`);
      }
    }
  }

  /** Espera a que se cumpla algo, comprobándolo con cada mensaje que llega. */
  async esperar(que: string, condicion: () => boolean, plazoMs = 10_000): Promise<void> {
    if (condicion()) return;
    await new Promise<void>((resolver, rechazar) => {
      const acabar = () => {
        clearTimeout(limite);
        this.#oyentes.delete(comprobar);
      };
      const comprobar = () => {
        if (!condicion()) return;
        acabar();
        resolver();
      };
      const limite = setTimeout(() => {
        acabar();
        rechazar(new Error(`${this.nombre}: han pasado ${plazoMs} ms esperando ${que}.`));
      }, plazoMs);
      this.#oyentes.add(comprobar);
    });
  }

  /** Primer mensaje de un tipo a partir de una posición de `mensajes`. */
  async esperarMensaje<T extends MensajeServidor['t']>(
    t: T,
    desde: number,
    sirve: (m: MensajeDe<T>) => boolean = () => true,
    plazoMs?: number,
  ): Promise<MensajeDe<T>> {
    const buscar = () =>
      this.mensajes.slice(desde).find((m) => m.t === t && sirve(m as MensajeDe<T>));
    await this.esperar(`un mensaje ${t}`, () => buscar() !== undefined, plazoMs);
    return buscar() as MensajeDe<T>;
  }
}

/** Nadie ha recibido semilla, tokens ni propuestas ajenas. */
export function comprobarPrivacidad(buzones: readonly Buzon[]): void {
  for (const buzon of buzones) {
    expect(buzon.fugas, `fugas hacia ${buzon.nombre}`).toEqual([]);
    const ajenos = buzones.filter((b) => b !== buzon).flatMap((b) => [...b.tokens]);
    const todo = JSON.stringify(buzon.mensajes);
    // Dos pestañas de la misma persona sí comparten token.
    for (const token of ajenos.filter((t) => !buzon.tokens.has(t))) {
      expect(todo.includes(token), `token ajeno enviado a ${buzon.nombre}`).toBe(false);
    }
  }
}

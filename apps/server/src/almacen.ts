import type { EstadoPartida, JugadorId, MensajeServidor } from '@fronteras/shared';

type MensajeSala = Extract<MensajeServidor, { t: 'sala' }>;
export type TipoSala = MensajeSala['tipo'];
export type FaseSala = MensajeSala['fase'];

export interface Sala {
  codigo: string;
  tipo: TipoSala;
  fase: FaseSala;
  version: number;
  finTurnoMs: number | null;
  /** Cuándo hace el bot su siguiente acción. null si no es el turno de un bot. */
  pasoBotMs: number | null;
  estado: EstadoPartida | null;
}

export interface JugadorSala {
  id: JugadorId;
  apodo: string;
  esBot: boolean;
  /** null para los bots. */
  token: string | null;
  /** Desde cuándo no tiene ninguna conexión, si se sabe. */
  desconectadoMs: number | null;
}

/**
 * Datos de una partida en el SQLite de su Durable Object.
 *
 * Se lee en cada mensaje en vez de guardar una copia en memoria: las consultas son síncronas y
 * locales, y así una hibernación o un reinicio no cambian nada.
 */
export class Almacen {
  constructor(private readonly storage: DurableObjectStorage) {}

  /** Las tablas se crean aquí y no al arrancar: un código sin usar no deja datos. */
  crear(codigo: string, tipo: TipoSala): boolean {
    if (this.existe()) return false;
    this.storage.transactionSync(() => {
      this.storage.sql.exec(`
        CREATE TABLE sala (
          unica INTEGER PRIMARY KEY CHECK (unica = 1),
          codigo TEXT NOT NULL,
          tipo TEXT NOT NULL,
          fase TEXT NOT NULL,
          version INTEGER NOT NULL,
          fin_turno_ms INTEGER,
          paso_bot_ms INTEGER,
          estado TEXT
        );
        CREATE TABLE jugadores (
          orden INTEGER PRIMARY KEY AUTOINCREMENT,
          id TEXT NOT NULL UNIQUE,
          apodo TEXT NOT NULL,
          es_bot INTEGER NOT NULL,
          token TEXT UNIQUE,
          desconectado_ms INTEGER
        );
        CREATE TABLE acciones (
          jugador TEXT NOT NULL,
          id_accion TEXT NOT NULL,
          PRIMARY KEY (jugador, id_accion)
        ) WITHOUT ROWID;
      `);
      this.storage.sql.exec(
        `INSERT INTO sala (unica, codigo, tipo, fase, version) VALUES (1, ?, ?, 'esperando', 0)`,
        codigo,
        tipo,
      );
    });
    return true;
  }

  private existe(): boolean {
    return (
      this.storage.sql
        .exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sala'`)
        .toArray().length > 0
    );
  }

  sala(): Sala | null {
    if (!this.existe()) return null;
    const fila = this.storage.sql
      .exec<{
        codigo: string;
        tipo: string;
        fase: string;
        version: number;
        fin_turno_ms: number | null;
        paso_bot_ms: number | null;
        estado: string | null;
      }>('SELECT codigo, tipo, fase, version, fin_turno_ms, paso_bot_ms, estado FROM sala')
      .one();
    return {
      codigo: fila.codigo,
      tipo: fila.tipo as TipoSala,
      fase: fila.fase as FaseSala,
      version: fila.version,
      finTurnoMs: fila.fin_turno_ms,
      pasoBotMs: fila.paso_bot_ms,
      estado: fila.estado === null ? null : (JSON.parse(fila.estado) as EstadoPartida),
    };
  }

  /** Próxima hora a la que hay algo que hacer, o null si no queda nada pendiente. */
  proximaHora(): number | null {
    const fila = this.storage.sql
      .exec<Record<string, number | null>>('SELECT fin_turno_ms, paso_bot_ms FROM sala')
      .one();
    const horas = Object.values(fila).filter((h) => h !== null);
    return horas.length > 0 ? Math.min(...horas) : null;
  }

  /** Guarda la partida y, en la misma transacción, la acción que ha causado el cambio. */
  guardarPartida(
    partida: Pick<Sala, 'fase' | 'version' | 'finTurnoMs' | 'pasoBotMs'> & { estado: EstadoPartida },
    accion?: { jugadorId: JugadorId; idAccion: string },
  ): void {
    this.storage.transactionSync(() => {
      this.storage.sql.exec(
        'UPDATE sala SET fase = ?, version = ?, fin_turno_ms = ?, paso_bot_ms = ?, estado = ?',
        partida.fase,
        partida.version,
        partida.finTurnoMs,
        partida.pasoBotMs,
        JSON.stringify(partida.estado),
      );
      if (accion) {
        this.storage.sql.exec(
          'INSERT INTO acciones (jugador, id_accion) VALUES (?, ?)',
          accion.jugadorId,
          accion.idAccion,
        );
      }
    });
  }

  accionAplicada(jugadorId: JugadorId, idAccion: string): boolean {
    return (
      this.storage.sql
        .exec('SELECT 1 FROM acciones WHERE jugador = ? AND id_accion = ?', jugadorId, idAccion)
        .toArray().length > 0
    );
  }

  /** Por orden de llegada. */
  jugadores(): JugadorSala[] {
    return this.storage.sql
      .exec<{
        id: string;
        apodo: string;
        es_bot: number;
        token: string | null;
        desconectado_ms: number | null;
      }>('SELECT id, apodo, es_bot, token, desconectado_ms FROM jugadores ORDER BY orden')
      .toArray()
      .map((f) => ({
        id: f.id,
        apodo: f.apodo,
        esBot: f.es_bot === 1,
        token: f.token,
        desconectadoMs: f.desconectado_ms,
      }));
  }

  anadirJugador(jugador: Omit<JugadorSala, 'desconectadoMs'>): void {
    this.storage.sql.exec(
      'INSERT INTO jugadores (id, apodo, es_bot, token) VALUES (?, ?, ?, ?)',
      jugador.id,
      jugador.apodo,
      jugador.esBot ? 1 : 0,
      jugador.token,
    );
  }

  quitarJugador(id: JugadorId): void {
    this.storage.sql.exec('DELETE FROM jugadores WHERE id = ?', id);
  }

  marcarDesconexion(id: JugadorId, desdeMs: number | null): void {
    this.storage.sql.exec('UPDATE jugadores SET desconectado_ms = ? WHERE id = ?', desdeMs, id);
  }
}

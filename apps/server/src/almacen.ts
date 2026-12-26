import type { EstadoPartida, JugadorId, MensajeServidor } from '@fronteras/shared';

type MensajeSala = Extract<MensajeServidor, { t: 'sala' }>;
export type TipoSala = MensajeSala['tipo'];
export type FaseSala = MensajeSala['fase'];

export interface Sala {
  codigo: string;
  tipo: TipoSala;
  fase: FaseSala;
  /** Cuántas partidas se han empezado en la sala, contando la revancha. */
  partida: number;
  version: number;
  finTurnoMs: number | null;
  /** Cuándo hace el bot su siguiente acción. null si no es el turno de un bot. */
  pasoBotMs: number | null;
  /** Cuándo se comprueba si se puede borrar. null durante la partida, si hay alguien. */
  caducaMs: number | null;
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
  /** Turnos seguidos en los que se le ha agotado el tiempo sin hacer nada. */
  turnosSinActuar: number;
  /** Número del último turno de la partida, propio o ajeno, en el que hizo algo. */
  ultimoTurnoActivo: number;
  /** Está ausente y juega un bot en su lugar. */
  sustituido: boolean;
  /** Al terminar la partida: null mientras no conteste. */
  revancha: Respuesta | null;
}

/** «no»: ha dejado la sala. */
export type Respuesta = 'si' | 'no';

export type JugadorNuevo = Pick<JugadorSala, 'id' | 'apodo' | 'esBot' | 'token'>;

/**
 * Datos de una partida en el SQLite de su Durable Object.
 *
 * Se lee en cada mensaje en vez de guardar una copia en memoria: las consultas son síncronas y
 * locales, y así una hibernación o un reinicio no cambian nada.
 */
export class Almacen {
  constructor(private readonly storage: DurableObjectStorage) {}

  /** Las tablas se crean aquí y no al arrancar: un código sin usar no deja datos. */
  crear(codigo: string, tipo: TipoSala, caducaMs: number): boolean {
    if (this.existe()) return false;
    this.storage.transactionSync(() => {
      this.storage.sql.exec(`
        CREATE TABLE sala (
          unica INTEGER PRIMARY KEY CHECK (unica = 1),
          codigo TEXT NOT NULL,
          tipo TEXT NOT NULL,
          fase TEXT NOT NULL,
          partida INTEGER NOT NULL,
          version INTEGER NOT NULL,
          fin_turno_ms INTEGER,
          paso_bot_ms INTEGER,
          caduca_ms INTEGER,
          limite_revancha_ms INTEGER,
          estado TEXT
        );
        CREATE TABLE jugadores (
          orden INTEGER PRIMARY KEY AUTOINCREMENT,
          id TEXT NOT NULL UNIQUE,
          apodo TEXT NOT NULL,
          es_bot INTEGER NOT NULL,
          token TEXT UNIQUE,
          desconectado_ms INTEGER,
          turnos_sin_actuar INTEGER NOT NULL DEFAULT 0,
          ultimo_turno_activo INTEGER NOT NULL DEFAULT 0,
          sustituido INTEGER NOT NULL DEFAULT 0,
          revancha TEXT
        );
        CREATE TABLE acciones (
          jugador TEXT NOT NULL,
          id_accion TEXT NOT NULL,
          PRIMARY KEY (jugador, id_accion)
        ) WITHOUT ROWID;
      `);
      this.storage.sql.exec(
        `INSERT INTO sala (unica, codigo, tipo, fase, partida, version, caduca_ms)
         VALUES (1, ?, ?, 'esperando', 0, 0, ?)`,
        codigo,
        tipo,
        caducaMs,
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
        partida: number;
        version: number;
        fin_turno_ms: number | null;
        paso_bot_ms: number | null;
        caduca_ms: number | null;
        estado: string | null;
      }>('SELECT * FROM sala')
      .one();
    return {
      codigo: fila.codigo,
      tipo: fila.tipo as TipoSala,
      fase: fila.fase as FaseSala,
      partida: fila.partida,
      version: fila.version,
      finTurnoMs: fila.fin_turno_ms,
      pasoBotMs: fila.paso_bot_ms,
      caducaMs: fila.caduca_ms,
      estado: fila.estado === null ? null : (JSON.parse(fila.estado) as EstadoPartida),
    };
  }

  /** Próxima hora a la que hay algo que hacer, o null si no queda nada pendiente. */
  proximaHora(): number | null {
    const fila = this.storage.sql
      .exec<Record<string, number | null>>('SELECT fin_turno_ms, paso_bot_ms, caduca_ms FROM sala')
      .one();
    const horas = Object.values(fila).filter((h) => h !== null);
    return horas.length > 0 ? Math.min(...horas) : null;
  }

  aplazarCaducidad(caducaMs: number | null): void {
    this.storage.sql.exec('UPDATE sala SET caduca_ms = ?', caducaMs);
  }

  /** No deja nada: ni tablas ni alarma. El código queda libre. */
  borrar(): Promise<void> {
    return this.storage.deleteAll();
  }

  /** Guarda la partida y, en la misma transacción, la acción que ha causado el cambio. */
  guardarPartida(
    partida: Omit<Sala, 'codigo' | 'tipo' | 'estado'> & { estado: EstadoPartida },
    accion?: { jugadorId: JugadorId; idAccion: string },
  ): void {
    this.storage.transactionSync(() => {
      this.storage.sql.exec(
        `UPDATE sala SET fase = ?, partida = ?, version = ?, fin_turno_ms = ?, paso_bot_ms = ?,
         caduca_ms = ?, limite_revancha_ms = NULL, estado = ?`,
        partida.fase,
        partida.partida,
        partida.version,
        partida.finTurnoMs,
        partida.pasoBotMs,
        partida.caducaMs,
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
        turnos_sin_actuar: number;
        ultimo_turno_activo: number;
        sustituido: number;
        revancha: string | null;
      }>('SELECT * FROM jugadores ORDER BY orden')
      .toArray()
      .map((f) => ({
        id: f.id,
        apodo: f.apodo,
        esBot: f.es_bot === 1,
        token: f.token,
        desconectadoMs: f.desconectado_ms,
        turnosSinActuar: f.turnos_sin_actuar,
        ultimoTurnoActivo: f.ultimo_turno_activo,
        sustituido: f.sustituido === 1,
        revancha: f.revancha as Respuesta | null,
      }));
  }

  anadirJugador(jugador: JugadorNuevo): void {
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

  anotarActividad(id: JugadorId, turno: number): void {
    this.storage.sql.exec(
      'UPDATE jugadores SET turnos_sin_actuar = 0, ultimo_turno_activo = ? WHERE id = ?',
      turno,
      id,
    );
  }

  anotarTurnoSinActuar(id: JugadorId, sustituir: boolean): void {
    this.storage.sql.exec(
      `UPDATE jugadores SET turnos_sin_actuar = turnos_sin_actuar + 1, sustituido = ?
       WHERE id = ?`,
      sustituir ? 1 : 0,
      id,
    );
  }

  /** La persona vuelve a jugar. En su turno, también cambian las horas pendientes. */
  devolverControl(id: JugadorId, horas: Pick<Sala, 'finTurnoMs' | 'pasoBotMs'>): void {
    this.storage.transactionSync(() => {
      this.storage.sql.exec(
        'UPDATE jugadores SET turnos_sin_actuar = 0, sustituido = 0 WHERE id = ?',
        id,
      );
      this.storage.sql.exec(
        'UPDATE sala SET fin_turno_ms = ?, paso_bot_ms = ?',
        horas.finTurnoMs,
        horas.pasoBotMs,
      );
    });
  }

  /** Hasta cuándo se espera a que contesten los demás, o null si nadie ha pedido la revancha. */
  limiteRevancha(): number | null {
    return this.storage.sql
      .exec<{ limite_revancha_ms: number | null }>('SELECT limite_revancha_ms FROM sala')
      .one().limite_revancha_ms;
  }

  ponerLimiteRevancha(limiteMs: number | null): void {
    this.storage.sql.exec('UPDATE sala SET limite_revancha_ms = ?', limiteMs);
  }

  responderRevancha(id: JugadorId, respuesta: Respuesta | null): void {
    this.storage.sql.exec('UPDATE jugadores SET revancha = ? WHERE id = ?', respuesta, id);
  }

  /** Nadie ha faltado ni contestado: queda como antes de la primera partida. */
  reiniciarJugadores(): void {
    this.storage.sql.exec(
      `UPDATE jugadores SET turnos_sin_actuar = 0, ultimo_turno_activo = 0, sustituido = 0,
       revancha = NULL`,
    );
  }

  marcarDesconexion(id: JugadorId, desdeMs: number | null): void {
    this.storage.sql.exec('UPDATE jugadores SET desconectado_ms = ? WHERE id = ?', desdeMs, id);
  }
}

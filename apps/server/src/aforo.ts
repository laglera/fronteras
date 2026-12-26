import { DurableObject } from 'cloudflare:workers';
import { LIMITES } from '@fronteras/shared';
import type { FaseSala } from './almacen';
import { comoRechazo, Rechazo, registrarError, sinPlazasHoy } from './errores';

/**
 * Cabecera con la dirección de quien pide, que escribe la función de la web encima de lo que
 * mande el navegador. A la cola le llega ya resumida.
 */
export const CABECERA_CONEXION = 'X-Conexion';

/** Por qué no se puede crear o empezar una partida. */
export type Negativa = 'demasiadasPartidas' | 'servidorLleno' | 'sinPlazasHoy';

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** Más de lo que dura una partida: pasado este tiempo, se da por perdido el aviso de su final. */
const OLVIDO_SALA_MS = 3 * HORA_MS;
const NOMBRE_AFORO = 'global';

/** El contador de partidas, o null donde no hay límites: en desarrollo y en las pruebas. */
export const aforoGlobal = (env: Env) =>
  env.SIN_LIMITES ? null : env.AFORO.getByName(NOMBRE_AFORO);

export function rechazoDe(negativa: Negativa): Rechazo {
  switch (negativa) {
    case 'demasiadasPartidas':
      return new Rechazo(
        negativa,
        'Has creado muchas partidas seguidas. Espera unos minutos o únete a una con su código.',
        true,
      );
    case 'servidorLleno':
      return new Rechazo(
        negativa,
        'Ahora mismo hay demasiadas partidas abiertas. Prueba otra vez dentro de un rato.',
        true,
      );
    case 'sinPlazasHoy':
      return sinPlazasHoy();
  }
}

/**
 * Lo que identifica a una conexión. En IPv6 cada casa recibe un bloque entero y sus aparatos
 * cambian de dirección dentro de él, así que cuenta el bloque.
 */
export function origen(direccion: string): string {
  const ipv4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(direccion)?.[1];
  if (ipv4) return ipv4;
  if (!direccion.includes(':')) return direccion;
  const [inicio = '', final] = direccion.toLowerCase().split('::');
  const grupos = inicio ? inicio.split(':') : [];
  if (final !== undefined) {
    const cola = final ? final.split(':') : [];
    while (grupos.length + cola.length < 8) grupos.push('0');
    grupos.push(...cola);
  }
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/** El plan gratuito se renueva a medianoche, hora universal. */
const fechaDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Cuenta las partidas de todo el juego para no agotar el plan gratuito. Hay un solo objeto.
 *
 * De cada conexión se guarda un resumen hecho con una clave al azar que cambia cada día, nunca su
 * dirección. Al día siguiente se borran los resúmenes y la clave.
 */
export class Aforo extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS dia (
        fecha TEXT PRIMARY KEY,
        clave BLOB NOT NULL,
        empezadas INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS creaciones (
        conexion TEXT NOT NULL,
        numero INTEGER NOT NULL,
        hora_ms INTEGER NOT NULL,
        PRIMARY KEY (conexion, numero)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS salas (
        codigo TEXT PRIMARY KEY,
        fase TEXT NOT NULL,
        desde_ms INTEGER NOT NULL
      ) WITHOUT ROWID;
    `);
  }

  /** Para la cola: el resumen de la conexión y si puede buscar partida. No cuenta nada. */
  async consultar(direccion: string): Promise<{ conexion: string; negativa: Negativa | null }> {
    const conexion = await this.resumir(direccion);
    return { conexion, negativa: this.negativaDia() ?? this.negativaConexion(conexion) };
  }

  /** Cuenta una sala nueva, si cabe. */
  async crearSala(direccion: string): Promise<Negativa | null> {
    const conexion = await this.resumir(direccion);
    const negativa =
      this.negativaDia() ??
      this.negativaConexion(conexion) ??
      (this.abiertas('esperando') >= LIMITES.salasEnEspera ? 'servidorLleno' : null);
    if (!negativa) this.contarCreacion(conexion);
    return negativa;
  }

  /** Cuenta una partida que va a empezar, si cabe. También las revanchas: gastan lo mismo. */
  empezar(): Negativa | null {
    const negativa =
      this.negativaDia() ??
      (this.abiertas('enCurso') >= LIMITES.partidasALaVez ? 'servidorLleno' : null);
    if (!negativa) this.sql.exec('UPDATE dia SET empezadas = empezadas + 1');
    return negativa;
  }

  /** La partida de la cola se le cuenta a la primera persona que esperaba. */
  empezarAleatoria(conexion: string): Negativa | null {
    const negativa = this.empezar();
    if (!negativa) this.contarCreacion(conexion);
    return negativa;
  }

  /** Cada sala avisa de sus cambios. null: ya no gasta nada. */
  anotar(codigo: string, fase: Exclude<FaseSala, 'terminada'> | null): void {
    if (fase === null) {
      this.sql.exec('DELETE FROM salas WHERE codigo = ?', codigo);
      return;
    }
    this.sql.exec(
      `INSERT INTO salas (codigo, fase, desde_ms) VALUES (?, ?, ?)
       ON CONFLICT DO UPDATE SET fase = excluded.fase, desde_ms = excluded.desde_ms`,
      codigo,
      fase,
      Date.now(),
    );
  }

  /** Al cambiar de día se borra todo lo del anterior, aunque no entre nadie. */
  override alarm(): void {
    const guardada = this.sql.exec<{ fecha: string }>('SELECT fecha FROM dia').toArray()[0];
    if (guardada?.fecha === fechaDe(Date.now())) this.programarLimpieza();
    else this.limpiar();
  }

  private limpiar(): void {
    this.sql.exec('DELETE FROM dia');
    this.sql.exec('DELETE FROM creaciones');
    this.sql.exec('DELETE FROM salas WHERE desde_ms < ?', Date.now() - OLVIDO_SALA_MS);
  }

  private programarLimpieza(): void {
    const medianoche = (Math.floor(Date.now() / DIA_MS) + 1) * DIA_MS;
    this.ctx.waitUntil(this.ctx.storage.setAlarm(medianoche));
  }

  private hoy(): { clave: ArrayBuffer; empezadas: number } {
    const fecha = fechaDe(Date.now());
    const leer = () =>
      this.sql
        .exec<{ clave: ArrayBuffer; empezadas: number }>(
          'SELECT clave, empezadas FROM dia WHERE fecha = ?',
          fecha,
        )
        .toArray()[0];
    const guardado = leer();
    if (guardado) return guardado;
    this.limpiar();
    const clave = crypto.getRandomValues(new Uint8Array(32));
    this.sql.exec('INSERT INTO dia (fecha, clave, empezadas) VALUES (?, ?, 0)', fecha, clave);
    this.programarLimpieza();
    return leer()!;
  }

  private async resumir(direccion: string): Promise<string> {
    const clave = await crypto.subtle.importKey(
      'raw',
      this.hoy().clave,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const datos = new TextEncoder().encode(origen(direccion));
    const firma = new Uint8Array(await crypto.subtle.sign('HMAC', clave, datos));
    return Array.from(firma.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  private negativaDia(): Negativa | null {
    return this.hoy().empezadas >= LIMITES.partidasAlDia ? 'sinPlazasHoy' : null;
  }

  private negativaConexion(conexion: string): Negativa | null {
    const { porConexion, ventanaConexionMs, porConexionAlDia } = LIMITES.partidasCreadas;
    const ultimas = this.sql
      .exec<{ numero: number; hora_ms: number }>(
        `SELECT numero, hora_ms FROM creaciones WHERE conexion = ?
         ORDER BY numero DESC LIMIT ?`,
        conexion,
        porConexion,
      )
      .toArray();
    const seguidas =
      ultimas.length === porConexion && Date.now() - ultimas.at(-1)!.hora_ms < ventanaConexionMs;
    return seguidas || (ultimas[0]?.numero ?? 0) >= porConexionAlDia ? 'demasiadasPartidas' : null;
  }

  private contarCreacion(conexion: string): void {
    this.sql.exec(
      `INSERT INTO creaciones (conexion, numero, hora_ms)
       SELECT ?1, COALESCE(MAX(numero), 0) + 1, ?2 FROM creaciones WHERE conexion = ?1`,
      conexion,
      Date.now(),
    );
  }

  private abiertas(fase: FaseSala): number {
    return this.sql
      .exec<{ n: number }>(
        'SELECT COUNT(*) AS n FROM salas WHERE fase = ? AND desde_ms >= ?',
        fase,
        Date.now() - OLVIDO_SALA_MS,
      )
      .one().n;
  }
}

/** Si el contador falla por otra cosa que el plan agotado, se deja jugar: solo protege el gasto. */
export async function siCabe(
  pedir: Promise<Negativa | null> | undefined,
): Promise<Negativa | null> {
  try {
    return (await pedir) ?? null;
  } catch (error) {
    if (comoRechazo(error)) return 'sinPlazasHoy';
    registrarError('aforo', error);
    return null;
  }
}

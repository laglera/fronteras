import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import {
  esquemaMensajeServidor,
  esquemaRespuestaCrear,
  RUTAS,
  type Accion,
  type EstadoPartida,
  type JugadorId,
  type MensajeCliente,
  type MensajeServidor,
  type OperacionDiplomatica,
} from '@fronteras/shared';
import { expect } from 'vitest';

const ORIGEN = 'https://fronteras.test';

type Tipo = MensajeServidor['t'];
type De<T extends Tipo> = Extract<MensajeServidor, { t: T }>;

export const pedir = (ruta: string, init?: RequestInit) =>
  exports.default.fetch(new Request(ORIGEN + ruta, init));

export async function crearSala(): Promise<string> {
  const respuesta = await pedir(RUTAS.crearPartida, { method: 'POST' });
  expect(respuesta.status).toBe(201);
  return esquemaRespuestaCrear.parse(await respuesta.json()).codigo;
}

let contador = 0;
export const nuevoId = () => `accion-${String(++contador).padStart(5, '0')}`;

/** Una pestaña del navegador. Comprueba contra el contrato todo lo que recibe. */
export class Cliente {
  /** Todo lo recibido, tal como ha llegado. */
  readonly textos: string[] = [];
  readonly cierre: Promise<number>;
  jugadorId: JugadorId = '';
  token = '';
  version = -1;
  private readonly pendientes: string[] = [];
  private avisar: (() => void) | null = null;

  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', ({ data }) => {
      this.textos.push(data as string);
      this.pendientes.push(data as string);
      this.avisar?.();
    });
    this.cierre = new Promise((listo) => ws.addEventListener('close', (e) => listo(e.code)));
    ws.accept();
  }

  static async conectar(codigo: string): Promise<Cliente> {
    const respuesta = await pedir(RUTAS.socketPartida(codigo), {
      headers: { Upgrade: 'websocket' },
    });
    expect(respuesta.status).toBe(101);
    return new Cliente(respuesta.webSocket!);
  }

  static async unir(codigo: string, apodo: string, token?: string): Promise<Cliente> {
    const cliente = await Cliente.conectar(codigo);
    cliente.enviar({ t: 'unirse', apodo, ...(token && { token }) });
    const bienvenida = await cliente.recibir('bienvenida');
    cliente.jugadorId = bienvenida.jugadorId;
    cliente.token = bienvenida.token;
    return cliente;
  }

  async siguienteTexto(): Promise<string> {
    while (this.pendientes.length === 0) {
      await new Promise<void>((listo) => (this.avisar = listo));
    }
    return this.pendientes.shift()!;
  }

  async siguiente(): Promise<MensajeServidor> {
    const mensaje = esquemaMensajeServidor.parse(JSON.parse(await this.siguienteTexto()));
    if (mensaje.t === 'vista') this.version = mensaje.version;
    return mensaje;
  }

  /** Salta los mensajes de otros tipos. */
  async recibir<T extends Tipo>(t: T, cumple: (m: De<T>) => boolean = () => true): Promise<De<T>> {
    for (;;) {
      const mensaje = await this.siguiente();
      if (mensaje.t === t && cumple(mensaje as De<T>)) return mensaje as De<T>;
    }
  }

  /** Lo que ha llegado hasta ahora: el servidor atiende los mensajes en orden. */
  async hastaAhora(): Promise<MensajeServidor[]> {
    this.enviar({ t: 'unirse', apodo: 'Marca' });
    const recibidos: MensajeServidor[] = [];
    for (;;) {
      const mensaje = await this.siguiente();
      if (mensaje.t === 'error' && mensaje.mensaje.startsWith('Ya has entrado')) return recibidos;
      recibidos.push(mensaje);
    }
  }

  enviar(mensaje: MensajeCliente): void {
    this.enviarTexto(JSON.stringify(mensaje));
  }

  enviarTexto(texto: string | ArrayBuffer): void {
    this.ws.send(texto);
  }

  actuar(accion: Accion, versionEstado = this.version, idAccion = nuevoId()): string {
    this.enviar({ t: 'accion', idAccion, versionEstado, accion });
    return idAccion;
  }

  negociar(operacion: OperacionDiplomatica, idAccion = nuevoId()): string {
    this.enviar({ t: 'diplomacia', idAccion, operacion });
    return idAccion;
  }

  cerrar(): void {
    this.ws.close(1000);
  }
}

/** Partida empezada, con la primera vista ya recibida. Con el motor falso empieza el primero. */
export async function partidaEmpezada(personas: number) {
  const codigo = await crearSala();
  const clientes: Cliente[] = [];
  for (let i = 1; i <= personas; i++) clientes.push(await Cliente.unir(codigo, `Persona ${i}`));
  clientes[0]!.enviar({ t: 'empezar' });
  const vistas = await Promise.all(clientes.map((c) => c.recibir('vista')));
  return { codigo, clientes, vista: vistas[0]! };
}

export const objeto = (codigo: string) => env.PARTIDAS.getByName(codigo);

export function estadoGuardado(codigo: string): Promise<EstadoPartida> {
  return runInDurableObject(objeto(codigo), (_, { storage }) => {
    const { estado } = storage.sql.exec<{ estado: string }>('SELECT estado FROM sala').one();
    return JSON.parse(estado) as EstadoPartida;
  });
}

export const reclutar = (tropas = 1): Accion => ({ tipo: 'reclutar', territorio: 'no-a', tropas });
export const terminar: Accion = { tipo: 'terminarTurno' };

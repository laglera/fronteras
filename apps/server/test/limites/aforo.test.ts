import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { esquemaRespuestaError, LIMITES, RUTAS } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { origen } from '../../src/aforo';
import worker from '../../src/index';
import { CADUCIDAD_MS } from '../../src/partida';
import {
  avanzarHastaAlarma,
  Cliente,
  ClienteCola,
  crearSala,
  objeto,
  partidaEmpezada,
  pedir,
} from '../ayudas';

const { porConexion, ventanaConexionMs, porConexionAlDia } = LIMITES.partidasCreadas;
const MUCHAS = 'Has creado muchas partidas seguidas. Espera unos minutos o únete a una con su código.';
const HOY_NO = 'Hoy ya no caben más partidas. Vuelve mañana.';
const CASA = '203.0.113.7';
const de = (direccion: string) => ({ 'X-Conexion': direccion });

const aforo = () => env.AFORO.getByName('global');
const sql = (consulta: string, ...datos: (string | number)[]) =>
  runInDurableObject(aforo(), (_, { storage }) => storage.sql.exec(consulta, ...datos).toArray());

const crear = (direccion?: string) =>
  pedir(RUTAS.crearPartida, { method: 'POST', headers: direccion ? de(direccion) : {} });
async function rechazada(respuesta: Response) {
  return { estado: respuesta.status, ...esquemaRespuestaError.parse(await respuesta.json()) };
}
const pasanMs = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 10, 9) });
  for (const tabla of ['dia', 'creaciones', 'salas']) await sql(`DELETE FROM ${tabla}`);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('partidas creadas por una conexión', () => {
  it('son diez cada diez minutos, y las demás conexiones siguen creando', async () => {
    for (let i = 0; i < porConexion; i++) {
      expect((await crear(CASA)).status).toBe(201);
      pasanMs(1_000);
    }
    expect(await rechazada(await crear(CASA))).toEqual({
      estado: 429,
      codigo: 'demasiadasPartidas',
      mensaje: MUCHAS,
    });
    expect((await crear('203.0.113.8')).status).toBe(201);
    // Vuelve a caber una en cuanto la primera cumple diez minutos.
    pasanMs(ventanaConexionMs - porConexion * 1_000);
    expect((await crear(CASA)).status).toBe(201);
    expect((await crear(CASA)).status).toBe(429);
  });

  it('son cuarenta al día, y al día siguiente se empieza de cero', async () => {
    for (let i = 0; i < porConexionAlDia; i++) {
      await sql('DELETE FROM salas');
      expect((await crear(CASA)).status).toBe(201);
      pasanMs(ventanaConexionMs / 5);
    }
    pasanMs(ventanaConexionMs);
    expect((await rechazada(await crear(CASA))).mensaje).toBe(MUCHAS);
    vi.setSystemTime(Date.UTC(2027, 0, 11, 0, 0, 1));
    expect((await crear(CASA)).status).toBe(201);
  });

  it('sin saber la dirección se cuentan juntas, y otras cabeceras no engañan', async () => {
    for (let i = 0; i < porConexion; i++) {
      const headers = { 'X-Forwarded-For': `198.51.100.${i}`, 'CF-Connecting-IP': `192.0.2.${i}` };
      expect((await pedir(RUTAS.crearPartida, { method: 'POST', headers })).status).toBe(201);
    }
    expect((await crear()).status).toBe(429);
  });

  it('ni unirse ni la revancha cuentan', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    for (let i = 0; i < porConexion; i++) await crear(CASA);
    const sala = await crearSala(de('203.0.113.9'));
    expect((await Cliente.unir(sala, 'Ana')).jugadorId).toBe('j1');

    const [ana, blas] = clientes as [Cliente, Cliente];
    ana.actuar({ tipo: 'atacar', origen: 'groenlandia', destino: 'siberia', tropas: 1 });
    for (const c of [ana, blas]) await c.recibir('vista', (m) => m.vista.fase === 'terminada');
    const antes = await sql('SELECT * FROM creaciones');
    for (const c of [ana, blas]) c.enviar({ t: 'revancha', partida: 1 });
    await ana.recibir('vista', (m) => m.partida === 2);
    expect(await sql('SELECT * FROM creaciones')).toEqual(antes);
    expect(await sql('SELECT empezadas FROM dia')).toEqual([{ empezadas: 2 }]);
    expect(await sql('SELECT fase FROM salas WHERE codigo = ?', codigo)).toEqual([
      { fase: 'enCurso' },
    ]);
  });

  it('una partida aleatoria se le cuenta solo a quien esperaba primero', async () => {
    const cola = await Promise.all(
      [1, 2, 3, 4].map(async (n) => {
        const c = await ClienteCola.conectar(de(`203.0.113.${n}`));
        c.enviar({ t: 'unirse', apodo: `Persona ${n}` });
        return c;
      }),
    );
    for (const c of cola) await c.recibir('emparejado');
    expect(await sql('SELECT numero FROM creaciones')).toEqual([{ numero: 1 }]);

    for (let i = 0; i < porConexion; i++) await crear(CASA);
    const otra = await ClienteCola.conectar(de(CASA));
    expect((await otra.recibir('error')).mensaje).toBe(MUCHAS);
    expect(await otra.cierre).toBe(1008);
  });
});

describe('direcciones', () => {
  it('no se guardan: solo un resumen con clave, que se borra al día siguiente', async () => {
    const ipv6 = '2001:db8:85a3:12::8a2e:370';
    await crear(CASA);
    await crear(ipv6);
    const buscando = await ClienteCola.conectar(de(CASA));
    buscando.enviar({ t: 'unirse', apodo: 'Ana' });
    await buscando.recibir('cola');
    const enLaCola = await runInDurableObject(env.COLA.getByName('global'), (_, ctx) =>
      ctx.getWebSockets().map((ws) => ws.deserializeAttachment() as { origen: string }),
    );
    const creaciones = await sql('SELECT * FROM creaciones');
    expect(creaciones).toHaveLength(2);
    expect(creaciones.map((c) => c.conexion)).toContain(enLaCola[0]!.origen);
    const todo = JSON.stringify([creaciones, enLaCola, await sql('SELECT * FROM salas')]);
    expect(todo).not.toContain(CASA);
    expect(todo).not.toContain('2001:db8');
    for (const { conexion } of creaciones) expect(conexion).toMatch(/^[0-9a-f]{32}$/);

    // Aunque no entre nadie más.
    vi.setSystemTime(Date.UTC(2027, 0, 11));
    expect(await runDurableObjectAlarm(aforo())).toBe(true);
    expect(await sql('SELECT * FROM creaciones')).toEqual([]);
    expect(await sql('SELECT * FROM dia')).toEqual([]);
    // Con la clave nueva, la misma dirección da otro resumen.
    await crear(CASA);
    expect(todo).not.toContain((await sql('SELECT conexion FROM creaciones'))[0]!.conexion);
    buscando.cerrar();
  });

  it('en IPv6 cuenta el bloque de la casa y no cada aparato', () => {
    expect(origen('2001:db8:85a3:12::8a2e:370')).toBe('2001:db8:85a3:12');
    expect(origen('2001:0DB8:85a3:0012:1:2:3:4')).toBe('2001:db8:85a3:12');
    expect(origen('2001:db8::1')).toBe('2001:db8:0:0');
    expect(origen('::1')).toBe('0:0:0:0');
    expect(origen('::ffff:203.0.113.7')).toBe(CASA);
    expect(origen(CASA)).toBe(CASA);
  });
});

describe('tope del plan gratuito', () => {
  const llenarDia = () => sql('UPDATE dia SET empezadas = ?', LIMITES.partidasAlDia);

  it('con el día lleno no se crea, no se busca y no se empieza; mañana, sí', async () => {
    const codigo = await crearSala(de(CASA));
    const ana = await Cliente.unir(codigo, 'Ana');
    ana.enviar({ t: 'anadirBot' });
    await llenarDia();
    expect(await rechazada(await crear('203.0.113.8'))).toEqual({
      estado: 503,
      codigo: 'sinPlazasHoy',
      mensaje: HOY_NO,
    });
    const cola = await ClienteCola.conectar(de('203.0.113.8'));
    expect(await cola.recibir('error')).toMatchObject({ codigo: 'sinPlazasHoy', mensaje: HOY_NO });

    ana.enviar({ t: 'empezar' });
    expect(await ana.recibir('error')).toMatchObject({ codigo: 'sinPlazasHoy', mensaje: HOY_NO });
    // La sala sigue abierta para cuando haya sitio.
    vi.setSystemTime(Date.UTC(2027, 0, 11));
    ana.enviar({ t: 'empezar' });
    expect((await ana.recibir('vista')).vista.fase).toBe('enCurso');
  });

  it('si se llena mientras se espera en la cola, lo dice al emparejar', async () => {
    const ana = await ClienteCola.conectar(de(CASA));
    ana.enviar({ t: 'unirse', apodo: 'Ana' });
    await ana.recibir('cola');
    await llenarDia();
    pasanMs(LIMITES.esperaColaMs);
    await runDurableObjectAlarm(env.COLA.getByName('global'));
    expect((await ana.recibir('error')).mensaje).toBe(HOY_NO);
    expect(await ana.cierre).toBe(1008);
  });

  it('una revancha que no cabe lo dice y deja mirar el final', async () => {
    const { clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    ana.actuar({ tipo: 'atacar', origen: 'groenlandia', destino: 'siberia', tropas: 1 });
    for (const c of [ana, blas]) await c.recibir('vista', (m) => m.vista.fase === 'terminada');
    await llenarDia();
    for (const c of [ana, blas]) c.enviar({ t: 'revancha', partida: 1 });
    for (const c of [ana, blas]) expect((await c.recibir('error')).mensaje).toBe(HOY_NO);
    expect(ana.recibidos('sala').at(-1)).toMatchObject({ fase: 'terminada', revancha: null });
  });

  it('hay un tope de salas en espera y otro de partidas a la vez', async () => {
    const ocupar = async (fase: string, cuantas: number) => {
      for (let i = 0; i < cuantas; i++) await aforo().anotar(`${fase}${i}`, fase as 'enCurso');
    };
    const codigo = await crearSala(de(CASA));
    const ana = await Cliente.unir(codigo, 'Ana');
    ana.enviar({ t: 'anadirBot' });
    await ocupar('esperando', LIMITES.salasEnEspera - 1);
    expect(await rechazada(await crear('203.0.113.8'))).toMatchObject({
      estado: 503,
      codigo: 'servidorLleno',
    });
    await ocupar('enCurso', LIMITES.partidasALaVez);
    ana.enviar({ t: 'empezar' });
    expect((await ana.recibir('error')).codigo).toBe('servidorLleno');
    await aforo().anotar('enCurso0', null);
    ana.enviar({ t: 'empezar' });
    await ana.recibir('vista');
    // Al empezar deja su hueco entre las que esperan.
    expect((await crear('203.0.113.8')).status).toBe(201);
    // Un aviso perdido no ocupa sitio para siempre.
    pasanMs(3 * 3_600_000 + 1);
    expect(await aforo().empezar()).toBeNull();
  });

  it('las salas abandonadas se borran solas y dejan su sitio', async () => {
    const codigo = await crearSala(de(CASA));
    expect(await sql('SELECT fase FROM salas')).toEqual([{ fase: 'esperando' }]);
    const creada = Date.now();
    expect(await avanzarHastaAlarma(codigo)).toBe(creada + CADUCIDAD_MS.sinEntrar);
    await vi.waitFor(async () => expect(await sql('SELECT * FROM salas')).toEqual([]));
    expect(await objeto(codigo).crear(codigo, 'privada')).toBe(true);
  });

  it('si el plan se agota en mitad de una partida, se dice y se cierra la conexión', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await runInDurableObject(objeto(codigo), (partida) => {
      const { almacen } = partida as unknown as { almacen: Record<string, () => void> };
      for (const metodo of ['guardarPartida', 'anotarActividad', 'marcarDesconexion']) {
        almacen[metodo] = () => {
          throw new Error('Exceeded allowed rows written in Durable Objects free tier.');
        };
      }
    });
    clientes[0]!.actuar({ tipo: 'terminarTurno' });
    expect((await clientes[0]!.recibir('error')).mensaje).toBe(HOY_NO);
    expect(await clientes[0]!.cierre).toBe(1008);
    registro.mockRestore();
  });

  it('si Cloudflare ya no deja usar las partidas, se dice igual', async () => {
    const agotado = () => {
      throw new Error('Exceeded allowed rows written in Durable Objects free tier.');
    };
    const roto = {
      SIN_LIMITES: 'si',
      PARTIDAS: { getByName: () => ({ crear: agotado, fetch: agotado }) },
    } as unknown as Env;
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const llamar = (ruta: string, init: RequestInit) =>
      worker.fetch!(new Request(`https://fronteras.test${ruta}`, init) as never, roto);
    expect(await rechazada(await llamar(RUTAS.crearPartida, { method: 'POST' }))).toEqual({
      estado: 503,
      codigo: 'sinPlazasHoy',
      mensaje: HOY_NO,
    });
    const socket = await llamar(RUTAS.socketPartida('ABC234'), { headers: { Upgrade: 'websocket' } });
    expect(socket.status).toBe(101);
    const recibido = new Promise((listo) =>
      socket.webSocket!.addEventListener('message', ({ data }) => listo(JSON.parse(data as string))),
    );
    socket.webSocket!.accept();
    expect(await recibido).toEqual({ t: 'error', codigo: 'sinPlazasHoy', mensaje: HOY_NO });
    registro.mockRestore();
  });
});

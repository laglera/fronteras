import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { LIMITES } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nuevoToken } from '../src/azar';
import { colaGlobal } from '../src/cola';
import { Cliente, ClienteCola, estadoGuardado, reforzar } from './ayudas';
import { motorFalso } from './motorFalso';

const abiertas: ClienteCola[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(async () => {
  // Hay una sola cola para todas las pruebas: cada una la deja vacía.
  await evictDurableObject(colaGlobal(env), { webSockets: 'close' });
  abiertas.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function reunir(personas: number): Promise<ClienteCola[]> {
  for (let i = 1; i <= personas; i++) {
    abiertas.push(await ClienteCola.entrar(`Persona ${i}`, i));
  }
  return abiertas;
}

async function agotarEspera(): Promise<void> {
  vi.setSystemTime(Date.now() + LIMITES.esperaColaMs);
  expect(await runDurableObjectAlarm(colaGlobal(env))).toBe(true);
}

const alarmaCola = () =>
  runInDurableObject(colaGlobal(env), (_, { storage }) => storage.getAlarm());

describe('partida aleatoria', () => {
  it.each([
    [1, 4],
    [2, 2],
    [3, 4],
  ])('al acabar la espera, %i persona(s) juegan una partida de %i', async (personas, total) => {
    const clientes = await reunir(personas);
    expect(await clientes[0]!.hastaAhora()).toHaveLength(personas - 1);
    await agotarEspera();

    const sitios = await Promise.all(clientes.map((c) => c.recibir('emparejado')));
    expect(new Set(sitios.map((s) => s.codigo)).size).toBe(1);
    expect(new Set(sitios.map((s) => s.token)).size).toBe(personas);
    for (const [i, { codigo, jugadorId, token }] of sitios.entries()) {
      const cliente = await Cliente.unir(codigo, 'Da igual', token);
      expect(cliente.jugadorId).toBe(jugadorId);
      const sala = await cliente.recibir('sala');
      expect(sala).toMatchObject({ tipo: 'aleatoria', fase: 'enCurso' });
      expect(sala.participantes).toHaveLength(total);
      expect(sala.participantes[i]).toMatchObject({ apodo: `Persona ${i + 1}`, conectado: true });
      const bots = sala.participantes.filter((p) => p.esBot);
      expect(bots).toHaveLength(total - personas);
      for (const { apodo } of bots) expect(apodo).toMatch(/^Bot /);
      expect((await cliente.recibir('vista')).vista.jugadores).toHaveLength(total);
    }
  });

  it('con 4 personas empieza sin esperar, y la quinta abre un grupo nuevo', async () => {
    const clientes = await reunir(4);
    const sitios = await Promise.all(clientes.map((c) => c.recibir('emparejado')));
    expect(sitios.map((s) => s.jugadorId)).toEqual(['j1', 'j2', 'j3', 'j4']);
    expect(await alarmaCola()).toBeNull();

    // Nadie recibe el token de otra persona ni datos internos.
    const { semilla } = await estadoGuardado(sitios[0]!.codigo);
    for (const [i, cliente] of clientes.entries()) {
      const recibido = cliente.textos.join('\n');
      expect(recibido).not.toContain(String(semilla));
      sitios.forEach(({ token }, j) => {
        if (i !== j) expect(recibido).not.toContain(token);
      });
    }

    await ClienteCola.entrar('Quinta', 1);
    expect(await alarmaCola()).toBe(Date.now() + LIMITES.esperaColaMs);
  });

  it('avisa de quién llega y quién se va sin mover la hora de empezar', async () => {
    const ana = await ClienteCola.entrar('Ana', 1);
    const empiezaMs = Date.now() + LIMITES.esperaColaMs;
    vi.setSystemTime(Date.now() + 10_000);
    const blas = await ClienteCola.entrar('Blas', 2);
    expect(await ana.recibir('cola')).toMatchObject({ personas: 2, empiezaMs });
    blas.cerrar();
    expect(await ana.recibir('cola')).toMatchObject({ personas: 1, empiezaMs });
    ana.cerrar();
    await ana.cierre;
    expect(await alarmaCola()).toBeNull();

    // La espera vuelve a contar desde la siguiente persona.
    const cloe = await ClienteCola.entrar('Cloe', 1);
    expect(await alarmaCola()).toBe(Date.now() + LIMITES.esperaColaMs);
    await agotarEspera();
    const { codigo } = await cloe.recibir('emparejado');
    const { jugadores } = await estadoGuardado(codigo);
    expect(jugadores.filter((j) => !j.esBot).map((j) => j.apodo)).toEqual(['Cloe']);
    // Una alarma repetida ya no encuentra a nadie.
    await runInDurableObject(colaGlobal(env), (cola) => cola.alarm!());
    expect(await cloe.hastaAhora()).toEqual([]);
  });

  it('sobrevive a una hibernación', async () => {
    const [ana, blas] = (await reunir(2)) as [ClienteCola, ClienteCola];
    await evictDurableObject(colaGlobal(env));
    const cloe = await ClienteCola.entrar('Cloe', 3);
    expect(await ana.recibir('cola', (m) => m.personas === 3)).toBeTruthy();
    await evictDurableObject(colaGlobal(env));
    await agotarEspera();
    const sitios = await Promise.all([ana, blas, cloe].map((c) => c.recibir('emparejado')));
    expect(sitios.map((s) => s.jugadorId)).toEqual(['j1', 'j2', 'j3']);
  });

  it('la partida sigue aunque alguien no llegue a entrar', async () => {
    const [ana] = (await reunir(2)) as [ClienteCola];
    await agotarEspera();
    const { codigo, token } = await ana.recibir('emparejado');
    const cliente = await Cliente.unir(codigo, 'Ana', token);
    expect((await cliente.recibir('sala')).participantes).toMatchObject([
      { conectado: true },
      { conectado: false, esBot: false },
    ]);
    await cliente.recibir('vista');
    cliente.actuar(reforzar());
    await cliente.recibir('vista');
  });
});

describe('mensajes de la cola', () => {
  it('una conexión ocupa un solo sitio, también después de emparejarse', async () => {
    const ana = await ClienteCola.entrar('Ana', 1);
    for (let i = 0; i < 5; i++) ana.enviar({ t: 'unirse', apodo: 'Otra' });
    for (let i = 0; i < 5; i++) expect((await ana.recibir('error')).codigo).toBe('mensajeInvalido');
    const blas = await ClienteCola.entrar('Blas', 2);
    await agotarEspera();
    await Promise.all([ana.recibir('emparejado'), blas.recibir('emparejado')]);
    ana.enviar({ t: 'unirse', apodo: 'Ana' });
    expect((await ana.recibir('error')).codigo).toBe('mensajeInvalido');
    expect(await alarmaCola()).toBeNull();
  });

  it('rechaza lo que no sea entrar con un apodo y corta a quien insiste', async () => {
    const intrusa = await ClienteCola.conectar();
    const malos = [
      'hola',
      JSON.stringify({ t: 'unirse', apodo: 'x' }),
      JSON.stringify({ t: 'unirse', apodo: 'Ana', token: nuevoToken() }),
      JSON.stringify({ t: 'empezar' }),
    ];
    for (const malo of malos) {
      intrusa.enviarTexto(malo);
      expect((await intrusa.recibir('error')).codigo).toBe('mensajeInvalido');
    }
    expect(await alarmaCola()).toBeNull();

    const ana = await ClienteCola.entrar('Ana', 1);
    intrusa.enviar({ t: 'unirse', apodo: 'Intrusa' });
    await ana.recibir('cola', (m) => m.personas === 2);
    for (let i = 0; i < LIMITES.mensajesPorVentana * 2; i++) intrusa.enviarTexto('x');
    expect(await intrusa.cierre).toBe(1008);
    await ana.recibir('cola', (m) => m.personas === 1);
  });

  it('si no se puede crear la partida, avisa y cierra', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(motorFalso, 'crearPartida').mockImplementation(() => {
      throw new Error('fallo');
    });
    const ana = await ClienteCola.entrar('Ana', 1);
    await agotarEspera();
    expect((await ana.recibir('error')).codigo).toBe('errorInterno');
    expect(await ana.cierre).toBe(1011);
    expect(registro).toHaveBeenCalled();
  });
});

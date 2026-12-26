import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CADUCIDAD_MS } from '../src/partida';
import {
  alarmaDe,
  avanzarHastaAlarma,
  Cliente,
  crearSala,
  objeto,
  partidaEmpezada,
} from './ayudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const tablas = (codigo: string) =>
  runInDurableObject(objeto(codigo), (_, { storage }) =>
    storage.sql
      .exec(`SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_cf%' ESCAPE '\\'`)
      .toArray(),
  );

async function esperarBorrado(codigo: string) {
  expect(await tablas(codigo)).toEqual([]);
  expect(await alarmaDe(codigo)).toBeNull();
  const tarde = await Cliente.conectar(codigo);
  expect((await tarde.recibir('error')).codigo).toBe('salaInexistente');
}

describe('salas sin empezar', () => {
  it('se borran si nadie llega a entrar, y el código vuelve a servir', async () => {
    const codigo = await crearSala();
    const indecisa = await Cliente.conectar(codigo);
    expect(await avanzarHastaAlarma(codigo)).toBe(Date.now());
    expect((await indecisa.recibir('error')).codigo).toBe('salaInexistente');
    expect(await indecisa.cierre).toBe(1008);
    await esperarBorrado(codigo);
    expect(await objeto(codigo).crear(codigo, 'privada')).toBe(true);
    expect((await Cliente.unir(codigo, 'Ana')).jugadorId).toBe('j1');
  });

  it('el plazo cuenta desde que se va la última persona', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    await ana.recibir('sala');
    // Con alguien dentro no se borra por mucho que pase.
    for (let i = 0; i < 3; i++) await avanzarHastaAlarma(codigo);
    expect(await ana.hastaAhora()).toEqual([]);

    vi.setSystemTime(Date.now() + 1_000);
    ana.cerrar();
    await ana.cierre;
    expect(await alarmaDe(codigo)).toBe(Date.now() + CADUCIDAD_MS.esperando);
    vi.setSystemTime(Date.now() + CADUCIDAD_MS.esperando - 1);
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    await avanzarHastaAlarma(codigo);
    vuelta.cerrar();
    await vuelta.cierre;
    await avanzarHastaAlarma(codigo);
    await esperarBorrado(codigo);
  });

  it('un reinicio que corta las conexiones sin avisar da otro plazo entero', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    await evictDurableObject(objeto(codigo), { webSockets: 'close' });
    // Como si el aviso del cierre no hubiera llegado.
    await runInDurableObject(objeto(codigo), (_, { storage }) => {
      storage.sql.exec('UPDATE jugadores SET desconectado_ms = NULL');
    });
    await avanzarHastaAlarma(codigo);
    expect(await alarmaDe(codigo)).toBe(Date.now() + CADUCIDAD_MS.esperando);
    expect((await Cliente.unir(codigo, 'Ana', ana.token)).jugadorId).toBe('j1');
  });
});

describe('partidas empezadas', () => {
  it('se cierran si faltan todos durante diez minutos, pero no si alguien vuelve antes', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const seVan = async (...quienes: Cliente[]) => {
      for (const c of quienes) {
        c.cerrar();
        await c.cierre;
      }
      return Date.now() + CADUCIDAD_MS.enCurso;
    };
    await seVan(ana, blas);
    for (let i = 0; i < 4; i++) await avanzarHastaAlarma(codigo);
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    await vuelta.recibir('vista');
    vi.setSystemTime(Date.now() + CADUCIDAD_MS.enCurso);
    await avanzarHastaAlarma(codigo);
    expect((await vuelta.recibir('vista')).vista.fase).toBe('enCurso');

    const cierre = await seVan(vuelta);
    while ((await alarmaDe(codigo)) !== null) {
      expect(await avanzarHastaAlarma(codigo)).toBeLessThanOrEqual(cierre);
    }
    expect(Date.now()).toBe(cierre);
    await esperarBorrado(codigo);
  });

  it('con alguien dentro no caducan; terminadas se borran cuando nadie las mira', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    blas.cerrar();
    await ana.recibir('sala', (s) => !s.participantes[1]!.conectado);
    const caducidades = () =>
      runInDurableObject(objeto(codigo), (_, { storage }) =>
        storage.sql.exec('SELECT caduca_ms FROM sala').one(),
      );
    expect(await caducidades()).toEqual({ caduca_ms: null });

    ana.actuar({ tipo: 'atacar', origen: 'alaska-y-canada-oeste', destino: 'rusia', tropas: 1 });
    await ana.recibir('vista', (v) => v.vista.fase === 'terminada');
    expect(await alarmaDe(codigo)).toBe(Date.now() + CADUCIDAD_MS.terminada);
    await avanzarHastaAlarma(codigo);
    ana.cerrar();
    await ana.cierre;

    const vuelta = await Cliente.unir(codigo, 'Blas', blas.token);
    expect((await vuelta.recibir('vista')).vista.fase).toBe('terminada');
    vuelta.cerrar();
    await vuelta.cierre;
    await avanzarHastaAlarma(codigo);
    await esperarBorrado(codigo);
  });
});

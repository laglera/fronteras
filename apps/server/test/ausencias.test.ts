import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { BALANCE, LIMITES } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MINIMO_AL_VOLVER_MS } from '../src/partida';
import {
  alarmaDe,
  avanzarHastaAlarma,
  Cliente,
  crearSala,
  estadoGuardado,
  objeto,
  partidaEmpezada,
  reforzar,
  terminar,
} from './ayudas';
import { AJENO, motorFalso } from './motorFalso';

const DURACION = BALANCE.turno.duracionMs;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const sustituida = (cliente: Cliente, valor = true) =>
  cliente.recibir('sala', (s) => s.participantes[0]!.sustituidoPorBot === valor);

/** Ana (j1) deja pasar un turno entero y después Blas (j2) termina el suyo. */
async function anaDejaPasar(codigo: string, blas: Cliente) {
  await avanzarHastaAlarma(codigo);
  await blas.recibir('vista', (v) => v.vista.turno.jugadorId === 'j2');
  blas.actuar(terminar);
  return blas.recibir('vista', (v) => v.vista.turno.jugadorId === 'j1');
}

/** Partida en la que empieza el tercer turno de Ana, que ya juega un bot. */
async function anaAusente() {
  const { codigo, clientes } = await partidaEmpezada(2);
  const [ana, blas] = clientes as [Cliente, Cliente];
  for (let i = 0; i < BALANCE.turno.turnosAusenteHastaBot; i++) await anaDejaPasar(codigo, blas);
  await ana.recibir('vista', (v) => v.vista.turno.numero === 5);
  return { codigo, ana, blas };
}

describe('personas ausentes', () => {
  it('tras dos turnos seguidos sin actuar juega un bot', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const blas = clientes[1]!;
    await anaDejaPasar(codigo, blas);
    // El segundo turno todavía es suyo entero.
    expect(await alarmaDe(codigo)).toBe(Date.now() + DURACION);
    await avanzarHastaAlarma(codigo);
    expect(await sustituida(blas)).toMatchObject({
      participantes: [
        { id: 'j1', esBot: false, conectado: true, sustituidoPorBot: true },
        { id: 'j2', sustituidoPorBot: false },
      ],
    });

    blas.actuar(terminar, (await estadoGuardado(codigo)).turno.numero);
    await blas.recibir('vista', (v) => v.vista.turno.numero === 5);
    expect(await alarmaDe(codigo)).toBe(Date.now() + LIMITES.pausaBotMs);
    await avanzarHastaAlarma(codigo);
    expect((await blas.recibir('vista')).vista.turno).toEqual({ jugadorId: 'j2', numero: 6 });
  });

  it.each([
    ['jugar sin terminar el turno', async (ana: Cliente) => void ana.actuar(reforzar(), 2)],
    [
      'intentar algo que no se puede',
      async (ana: Cliente) => void ana.actuar({ tipo: 'reforzar', territorio: AJENO, tropas: 1 }, 2),
    ],
    [
      'proponer un pacto',
      async (ana: Cliente) => void ana.negociar({ tipo: 'proponer', para: 'j2' }),
    ],
  ])('no cuenta como ausencia %s', async (_, actuar) => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    await anaDejaPasar(codigo, blas);
    await actuar(ana);
    await ana.hastaAhora();
    await anaDejaPasar(codigo, blas);
    await anaDejaPasar(codigo, blas);
    // Un turno activo reinicia la cuenta: hacen falta otros dos seguidos.
    expect(await alarmaDe(codigo)).toBe(Date.now() + DURACION);
    await avanzarHastaAlarma(codigo);
    await sustituida(blas);
  });

  it('terminar el turno a mano cuenta como haber actuado', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    await anaDejaPasar(codigo, blas);
    ana.actuar(terminar, 3);
    await blas.recibir('vista', (v) => v.vista.turno.numero === 4);
    blas.actuar(terminar);
    await blas.recibir('vista', (v) => v.vista.turno.numero === 5);
    await anaDejaPasar(codigo, blas);
    expect(await alarmaDe(codigo)).toBe(Date.now() + DURACION);
  });
});

describe('volver', () => {
  it('en mitad del turno devuelve el control con el tiempo que quede', async () => {
    const { codigo, ana, blas } = await anaAusente();
    const finTurnoMs = Date.now() + DURACION;
    ana.enviar({ t: 'volver' });
    await sustituida(blas, false);
    await sustituida(ana, false);
    expect(await alarmaDe(codigo)).toBe(finTurnoMs);
    ana.actuar(reforzar());
    expect((await ana.recibir('vista')).vista.territorios['groenlandia'].tropas).toBe(2);
    // Repetirlo no cambia nada.
    ana.enviar({ t: 'volver' });
    expect(await ana.hastaAhora()).toEqual([]);
  });

  it('con el turno casi agotado deja un tiempo mínimo, y todos ven la hora nueva', async () => {
    vi.spyOn(motorFalso, 'elegirAccionBot').mockReturnValue(reforzar());
    const { codigo, ana, blas } = await anaAusente();
    vi.setSystemTime(Date.now() + DURACION - 1_000);
    const finTurnoMs = Date.now() + MINIMO_AL_VOLVER_MS;
    ana.enviar({ t: 'volver' });
    for (const cliente of [ana, blas]) {
      expect(await cliente.recibir('vista')).toMatchObject({ version: ana.version, finTurnoMs });
    }
    // El paso que tenía pendiente el bot ya no se hace.
    await runDurableObjectAlarm(objeto(codigo));
    expect(await blas.hastaAhora()).toEqual([]);
    expect(await alarmaDe(codigo)).toBe(finTurnoMs);
  });

  it('una acción también devuelve el control, incluso si ya no vale', async () => {
    const { ana, blas } = await anaAusente();
    ana.actuar(reforzar());
    await sustituida(blas, false);
    expect((await blas.recibir('vista')).vista.territorios['groenlandia'].tropas).toBe(2);

    const otra = await anaAusente();
    otra.ana.actuar(reforzar(), 0);
    expect((await otra.ana.recibir('error')).codigo).toBe('versionAntigua');
    await sustituida(otra.blas, false);
    expect(await alarmaDe(otra.codigo)).toBe(Date.now() + DURACION);
  });

  it('volver a entrar devuelve el control, también tras un reinicio', async () => {
    const { codigo, ana } = await anaAusente();
    await evictDurableObject(objeto(codigo), { webSockets: 'close' });
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    expect((await vuelta.recibir('sala')).participantes[0]).toMatchObject({
      conectado: true,
      sustituidoPorBot: false,
    });
    await vuelta.recibir('vista');
    expect(await alarmaDe(codigo)).toBe(Date.now() + DURACION);
    vuelta.actuar(reforzar());
    await vuelta.recibir('vista');
  });

  it('fuera de su turno no toca el tiempo de quien juega', async () => {
    const { codigo, ana, blas } = await anaAusente();
    await avanzarHastaAlarma(codigo);
    await blas.recibir('vista', (v) => v.vista.turno.jugadorId === 'j2');
    const antes = await alarmaDe(codigo);
    vi.setSystemTime(Date.now() + DURACION - 1_000);
    ana.enviar({ t: 'volver' });
    await sustituida(blas, false);
    expect(await alarmaDe(codigo)).toBe(antes);
    expect(await blas.hastaAhora()).toEqual([]);
  });

  it('antes de empezar no tiene sentido', async () => {
    const sola = await Cliente.unir(await crearSala(), 'Sola');
    sola.enviar({ t: 'volver' });
    expect((await sola.recibir('error')).codigo).toBe('partidaNoEmpezada');
  });
});

describe('si se va el anfitrión', () => {
  it('la partida continúa y otra persona ocupa su papel', async () => {
    const { codigo, clientes } = await partidaEmpezada(3);
    const [ana, blas] = clientes as [Cliente, Cliente];
    ana.cerrar();
    expect(await blas.recibir('sala', (s) => !s.participantes[0]!.conectado)).toMatchObject({
      fase: 'enCurso',
      anfitrion: 'j2',
    });
    await avanzarHastaAlarma(codigo);
    await blas.recibir('vista', (v) => v.vista.turno.jugadorId === 'j2');
    blas.actuar(reforzar());
    await blas.recibir('vista');
  });
});

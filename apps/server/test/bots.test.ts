import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { BALANCE, LIMITES, type Accion } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOPE_DIPLOMACIA_BOTS } from '../src/partida';
import {
  alarmaDe,
  avanzarHastaAlarma,
  Cliente,
  estadoGuardado,
  objeto,
  partidaConBots,
  partidaEmpezada,
  reclutar,
  terminar,
} from './ayudas';
import { DETALLE_INTERNO, motorFalso } from './motorFalso';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const repetirAlarma = (codigo: string) =>
  runInDurableObject(objeto(codigo), (partida) => partida.alarm!());

describe('turno de un bot', () => {
  it('hace cada acción tras una pausa, y repetir la alarma no la duplica', async () => {
    vi.spyOn(motorFalso, 'elegirAccionBot').mockImplementation((v) =>
      v.territorios['no-a'].tropas < 3 ? reclutar() : terminar,
    );
    const { codigo, ana } = await partidaConBots(1);
    ana.actuar(terminar);
    let previa = await ana.recibir('vista');
    expect(previa.vista.turno.jugadorId).toBe('j2');

    for (const tropas of [2, 3]) {
      expect(await avanzarHastaAlarma(codigo)).toBe(previa.ahoraMs + LIMITES.pausaBotMs);
      await repetirAlarma(codigo);
      const vista = await ana.recibir('vista');
      expect(vista.version).toBe(previa.version + 1);
      expect(vista.vista.territorios['no-a'].tropas).toBe(tropas);
      expect(vista.finTurnoMs).toBe(previa.finTurnoMs);
      expect(await ana.hastaAhora()).toEqual([]);
      previa = vista;
    }
    await avanzarHastaAlarma(codigo);
    await repetirAlarma(codigo);
    expect(await ana.recibir('vista')).toMatchObject({
      version: previa.version + 1,
      vista: { ronda: 2, turno: { jugadorId: 'j1', numero: 3 } },
    });
    expect(await alarmaDe(codigo)).toBe(Date.now() + BALANCE.turno.duracionMs);
  });

  it('sigue tras un reinicio y nadie puede jugar por él', async () => {
    const { codigo, ana } = await partidaConBots(1);
    ana.actuar(terminar);
    await ana.recibir('vista');
    ana.actuar(reclutar());
    expect((await ana.recibir('error')).codigo).toBe('noEsTuTurno');
    await evictDurableObject(objeto(codigo));
    await avanzarHastaAlarma(codigo);
    expect((await ana.recibir('vista')).vista.turno.jugadorId).toBe('j1');
  });

  it('nunca pasa de la hora límite', async () => {
    vi.spyOn(motorFalso, 'elegirAccionBot').mockReturnValue(reclutar());
    const { codigo, ana } = await partidaConBots(1);
    ana.actuar(terminar);
    const { finTurnoMs } = await ana.recibir('vista');
    let hora = 0;
    while ((await estadoGuardado(codigo)).turno.jugadorId === 'j2') {
      hora = await avanzarHastaAlarma(codigo);
    }
    expect(hora).toBe(finTurnoMs);
  });

  it.each<[string, () => Accion]>([
    ['rechaza el motor', () => ({ tipo: 'fortificar', territorio: 'no-a' })],
    ['no cumple el contrato', () => ({ tipo: 'inventada' }) as unknown as Accion],
    ['lanza un error', () => { throw new Error('fallo del bot'); }],
  ])('pierde el turno si su acción %s', async (_, elegir) => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(motorFalso, 'elegirAccionBot').mockImplementation(elegir);
    const { codigo, ana } = await partidaConBots(1);
    ana.actuar(terminar);
    await ana.recibir('vista');
    await avanzarHastaAlarma(codigo);
    expect((await ana.recibir('vista')).vista.turno).toEqual({ jugadorId: 'j1', numero: 3 });
    expect(registro).toHaveBeenCalledOnce();
    expect(ana.textos.join()).not.toContain(DETALLE_INTERNO);
  });
});

describe('diplomacia de los bots', () => {
  /** Acepta todo lo que le propongan. */
  const aceptarTodo: typeof motorFalso.elegirDiplomaciaBot = ({ propuestas, yo }) => {
    const recibida = propuestas.find((p) => p.para === yo);
    return recibida ? { tipo: 'responder', propuestaId: recibida.id, aceptar: true } : null;
  };

  it('responde al recibir una propuesta, también fuera de su turno', async () => {
    vi.spyOn(motorFalso, 'elegirDiplomaciaBot').mockImplementation(aceptarTodo);
    const { ana, vista } = await partidaConBots(3);
    const id = ana.negociar({ tipo: 'proponer', para: 'j3', pacto: 'alianza' });
    expect(await ana.recibir('vista')).toMatchObject({ version: vista.version, idAccion: id });
    expect(await ana.recibir('vista')).toMatchObject({
      version: vista.version + 1,
      vista: { turno: { jugadorId: 'j1' }, propuestas: [], pactos: [{ jugadores: ['j1', 'j3'] }] },
    });
  });

  it('propone al empezar su turno y otro bot le contesta, sin que se entere nadie más', async () => {
    vi.spyOn(motorFalso, 'elegirDiplomaciaBot').mockImplementation((vista) => {
      if (vista.yo !== 'j2') return aceptarTodo(vista);
      return vista.pactos.length + vista.propuestas.length === 0
        ? { tipo: 'proponer', para: 'j3', pacto: 'alianza' }
        : null;
    });
    const { codigo, ana } = await partidaConBots(3);
    expect((await estadoGuardado(codigo)).pactos).toEqual([]);
    ana.actuar(terminar);
    await ana.recibir('vista', (v) => v.vista.pactos.length === 1);
    expect(ana.textos.join()).not.toContain('pactoPropuesto');
  });

  it('las propuestas de una persona durante el turno de un bot no lo retrasan', async () => {
    const { codigo, clientes } = await partidaEmpezada(3);
    const [, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    for (const c of clientes) c.actuar(terminar, (await estadoGuardado(codigo)).turno.numero);
    await cloe.recibir('vista', (v) => v.vista.turno.jugadorId === 'j4');
    const antes = await alarmaDe(codigo);
    vi.setSystemTime(Date.now() + 500);
    blas.negociar({ tipo: 'proponer', para: 'j3', pacto: 'alianza' });
    await cloe.recibir('vista');
    expect(await alarmaDe(codigo)).toBe(antes);
  });

  it('no se queda negociando sin fin ni deja a medias la acción de una persona', async () => {
    const elegir = vi
      .spyOn(motorFalso, 'elegirDiplomaciaBot')
      .mockImplementation(({ yo }) => ({
        tipo: 'proponer',
        para: yo === 'j2' ? 'j3' : 'j2',
        pacto: 'alianza',
      }));
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { codigo, ana } = await partidaConBots(3);
    ana.actuar(terminar);
    expect((await ana.recibir('vista')).vista.turno.jugadorId).toBe('j2');
    expect(elegir).toHaveBeenCalledTimes(TOPE_DIPLOMACIA_BOTS);

    elegir.mockReturnValue({ tipo: 'cancelar', pactoId: 'p99' });
    ana.negociar({ tipo: 'proponer', para: 'j4', pacto: 'alianza' });
    expect((await ana.recibir('vista')).vista.propuestas).toHaveLength(1);
    await avanzarHastaAlarma(codigo);
    await ana.recibir('vista', (v) => v.vista.turno.jugadorId === 'j3');
    expect(registro).toHaveBeenCalled();
  });
});

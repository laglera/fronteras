import { runDurableObjectAlarm } from 'cloudflare:test';
import { motor } from '@fronteras/engine';
import { BALANCE, TERRITORIO_IDS, type VistaPartida } from '@fronteras/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CADUCIDAD_MS } from '../../src/partida';
import {
  alarmaDe,
  avanzarHastaAlarma,
  Cliente,
  crearSala,
  estadoGuardado,
  objeto,
  partidaEmpezada,
  partidaGuardada,
} from '../ayudas';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Dos órdenes por segundo: más deprisa de lo que juega nadie y dentro del límite de mensajes. */
const RITMO_MS = 500;

/**
 * Juega por la persona con el criterio del bot, pactos incluidos. En los turnos ajenos el tiempo
 * avanza de alarma en alarma.
 */
async function jugarHastaElFinal(codigo: string, ana: Cliente) {
  let turnosPropios = 0;
  await ana.recibir('vista');
  for (;;) {
    // Un bot puede haber negociado después de la última vista leída: se parte de lo guardado.
    const { version, finTurnoMs, estado } = await partidaGuardada(codigo);
    const vista = motor.vistaPara(estado, ana.jugadorId);
    if (vista.fase === 'terminada') return { vista, turnosPropios };
    if (vista.turno.jugadorId !== ana.jugadorId) {
      expect(await avanzarHastaAlarma(codigo)).toBeLessThanOrEqual(finTurnoMs!);
      continue;
    }
    vi.setSystemTime(Date.now() + RITMO_MS);
    const operacion = motor.elegirDiplomaciaBot(vista, estado.semilla);
    if (operacion) {
      await ana.confirmar(ana.negociar(operacion));
      continue;
    }
    const accion = motor.elegirAccionBot(vista, estado.semilla);
    if (accion.tipo === 'terminarTurno') turnosPropios++;
    await ana.confirmar(ana.actuar(accion, version));
  }
}

describe('partida entera con las reglas reales', () => {
  it.each([
    { bots: 3, jugadores: 4 },
    { bots: 1, jugadores: 2 },
  ])('una persona y $bots bots llegan al final', async ({ bots, jugadores }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const registro = vi.spyOn(console, 'error');
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    for (let i = 0; i < bots; i++) ana.enviar({ t: 'anadirBot' });
    ana.enviar({ t: 'empezar' });

    const { vista, turnosPropios } = await jugarHastaElFinal(codigo, ana);
    await ana.hastaAhora();
    expect(ana.recibidos('vista').at(-1)!.vista).toEqual(vista);
    expect(vista.jugadores).toHaveLength(jugadores);
    expect(vista.resultado).not.toBeNull();
    expect(vista.ronda).toBeLessThanOrEqual(BALANCE.partida.rondas);
    expect(turnosPropios).toBeGreaterThan(0);
    // Ningún bot ha intentado nada que no pudiera hacer.
    expect(registro).not.toHaveBeenCalled();

    const { semilla } = await estadoGuardado(codigo);
    const recibido = ana.textos.join('\n');
    expect(recibido).not.toContain('semilla');
    expect(recibido).not.toMatch(new RegExp(`\\b${semilla}\\b`));

    await runDurableObjectAlarm(objeto(codigo));
    expect(await ana.hastaAhora()).toEqual([]);
  });

  it('volver a entrar no cambia el reparto ni las tropas de salida', async () => {
    const { codigo, clientes, vista: inicial } = await partidaEmpezada(2);
    const ana = clientes[0]!;
    const reparto = (v: VistaPartida) => ({
      duenos: TERRITORIO_IDS.map((t) => v.territorios[t].dueno),
      salidas: v.jugadores.map((j) => j.salida),
    });
    ana.cerrar();
    await ana.cierre;
    const otraVez = await Cliente.unir(codigo, 'Persona 1', ana.token);
    const vuelta = await otraVez.recibir('vista');
    expect(reparto(vuelta.vista)).toEqual(reparto(inicial.vista));
  });

  it('si se van todas las personas, juegan los bots hasta que la partida se cierra', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const registro = vi.spyOn(console, 'error');
    const { codigo, clientes } = await partidaEmpezada(3);
    for (const cliente of clientes) {
      cliente.cerrar();
      await cliente.cierre;
    }
    const cierre = Date.now() + CADUCIDAD_MS.enCurso;
    let { estado } = await partidaGuardada(codigo);
    while (estado.fase === 'enCurso' && (await alarmaDe(codigo))! < cierre) {
      await avanzarHastaAlarma(codigo);
      ({ estado } = await partidaGuardada(codigo));
    }
    expect(estado.turno.numero).toBeGreaterThan(6);
    if (estado.fase === 'enCurso') expect(await avanzarHastaAlarma(codigo)).toBe(cierre);
    expect(registro).not.toHaveBeenCalled();
  });
});

import { motor } from '@fronteras/engine';
import { BALANCE, type EstadoPartida } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  avanzarHastaAlarma,
  Cliente,
  estadoGuardado,
  partidaConBots,
  partidaEmpezada,
} from '../ayudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Los asientos se sortean: si empezara un bot, podría pactar antes que las personas. */
function losBotsSoloResponden() {
  const elegir = motor.elegirDiplomaciaBot;
  vi.spyOn(motor, 'elegirDiplomaciaBot').mockImplementation((vista) =>
    vista.propuestas.some((p) => p.para === vista.yo) ? elegir(vista) : null,
  );
}

const lealtades = ({ territorios }: Pick<EstadoPartida, 'territorios'>, id: string) =>
  Object.values(territorios)
    .filter((t) => t.dueno === id)
    .map((t) => t.lealtad);

describe('pactos con las reglas reales', () => {
  it('una persona propone, otra acepta y la primera traiciona; las demás solo ven lo público', async () => {
    losBotsSoloResponden();
    const { codigo, clientes } = await partidaEmpezada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];

    const id = ana.negociar({ tipo: 'proponer', para: 'j2', pacto: 'alianza' });
    const propuesta = (await ana.confirmar(id)).propuestas[0]!;
    const recibida = await blas.recibir('vista', (v) => v.vista.propuestas.length === 1);
    expect(recibida.vista.propuestas).toEqual([propuesta]);
    await cloe.hastaAhora();
    expect(cloe.textos.join()).not.toMatch(/pactoPropuesto|alianza/);

    const respuesta = { tipo: 'responder', propuestaId: propuesta.id, aceptar: true } as const;
    cloe.negociar(respuesta);
    expect((await cloe.recibir('error')).codigo).toBe('propuestaDesconocida');
    await blas.confirmar(blas.negociar(respuesta));
    const firmado = await cloe.recibir('vista', (v) => v.vista.pactos.length === 1);
    const pacto = firmado.vista.pactos[0]!;
    expect(pacto).toMatchObject({ tipo: 'alianza', jugadores: ['j1', 'j2'] });

    const antes = lealtades(await estadoGuardado(codigo), 'j1');
    await ana.confirmar(ana.negociar({ tipo: 'traicionar', pactoId: pacto.id }));
    const { eventos } = await cloe.recibir('eventos', (m) =>
      m.eventos.some((e) => e.tipo === 'pactoTraicionado'),
    );
    expect(eventos).toMatchObject([{ tipo: 'pactoTraicionado', por: 'j1' }]);
    const { vista } = await cloe.recibir('vista');
    expect(vista.pactos).toEqual([]);
    expect(lealtades(vista, 'j1')).toEqual(
      antes.map((l) => l - BALANCE.pactos.lealtadPerdidaPorTraicion),
    );
    ana.negociar({ tipo: 'proponer', para: 'j3', pacto: 'noAgresion' });
    expect((await ana.recibir('error')).codigo).toBe('pactosVetados');
  });

  it('un bot contesta en el momento a una persona', async () => {
    losBotsSoloResponden();
    const { ana } = await partidaConBots(3);
    await ana.confirmar(ana.negociar({ tipo: 'proponer', para: 'j3', pacto: 'noAgresion' }));
    // Al empezar todos valen casi lo mismo, así que le interesa.
    const { vista } = await ana.recibir('vista', (v) => v.vista.propuestas.length === 0);
    expect(vista.pactos).toMatchObject([{ tipo: 'noAgresion', jugadores: ['j1', 'j3'] }]);
  });

  it('los bots firman pactos entre ellos y sus propuestas no llegan a nadie más', async () => {
    const registro = vi.spyOn(console, 'error');
    let entreBots = 0;
    // Depende de la semilla: se juegan partidas hasta que ocurre.
    for (let i = 0; i < 10 && entreBots === 0; i++) {
      const { codigo, ana } = await partidaConBots(3);
      while ((await estadoGuardado(codigo)).fase === 'enCurso') await avanzarHastaAlarma(codigo);
      await ana.hastaAhora();

      const eventos = ana.recibidos('eventos').flatMap((m) => m.eventos);
      for (const evento of eventos) {
        if ('propuesta' in evento) {
          expect([evento.propuesta.de, evento.propuesta.para]).toContain(ana.jugadorId);
        }
        if (evento.tipo === 'pactoFirmado' && !evento.pacto.jugadores.includes(ana.jugadorId)) {
          entreBots++;
        }
      }
      for (const { vista } of ana.recibidos('vista')) {
        for (const { de, para } of vista.propuestas) expect([de, para]).toContain(ana.jugadorId);
      }
    }
    expect(entreBots).toBeGreaterThan(0);
    expect(registro).not.toHaveBeenCalled();
  });
});

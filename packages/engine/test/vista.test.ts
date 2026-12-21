import { esquemaEvento, esquemaVista, type Evento, type Propuesta } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { con, conJugador, evento, hacer, idDe, nueva, reparto, terminar } from './ayudas';

const propuesta: Propuesta = {
  id: 'p1',
  tipo: 'alianza',
  de: 'j1',
  para: 'j2',
  caducaConTurnos: 1,
};

describe('vista', () => {
  it('cumple el esquema estricto y no lleva datos internos', () => {
    const estado = { ...nueva(4), propuestas: [propuesta] };
    for (const { id } of estado.jugadores) {
      const vista = motor.vistaPara(estado, id);
      expect(esquemaVista.parse(vista)).toEqual(vista);
      for (const clave of ['semilla', 'azar', 'siguienteId'])
        expect(vista).not.toHaveProperty(clave);
    }
  });

  it('solo incluye las propuestas propias', () => {
    const estado = { ...nueva(4), propuestas: [propuesta] };
    expect(motor.vistaPara(estado, 'j1').propuestas).toEqual([propuesta]);
    expect(motor.vistaPara(estado, 'j2').propuestas).toEqual([propuesta]);
    expect(motor.vistaPara(estado, 'j3').propuestas).toEqual([]);
  });

  it('calcula puntos, totales, guarnición y milicia', () => {
    const estado = reparto(2, [['no-a', 'no-b'], ['se-a']]);
    const vista = motor.vistaPara(estado, idDe(estado, 0));
    expect(vista.jugadores[0]).toMatchObject({
      puntos: 12,
      numTerritorios: 2,
      numTropas: 10,
      poblacionTotal: 20,
    });
    expect(vista.territorios['no-a']).toMatchObject({ guarnicion: 3, milicia: 2 });
  });

  it('la previsión coincide con el turno siguiente', () => {
    const estado = conJugador(
      con(reparto(2, [['no-a'], ['se-a', 'se-b', 'se-d']]), {
        'se-a': { tropas: 40 },
        'se-b': { tropas: 0, lealtad: 25 },
      }),
      1,
      { comida: 0, capital: null },
    );
    const { prevision } = motor.vistaPara(estado, idDe(estado, 0)).jugadores[1]!;
    const inicio = evento(terminar(estado).eventos, 'turnoIniciado')!;
    expect(prevision).toEqual({ oro: inicio.oro, comida: inicio.comida });
    expect(prevision.comida).toBeLessThan(0);
  });
});

describe('eventos', () => {
  it('oculta a los demás los eventos privados', () => {
    const publico: Evento = { tipo: 'turnoTerminado', jugadorId: 'j1' };
    const eventos: Evento[] = [
      publico,
      { tipo: 'pactoPropuesto', propuesta },
      { tipo: 'pactoRechazado', propuesta },
      { tipo: 'propuestaCaducada', propuesta },
    ];
    expect(motor.eventosPara(eventos, 'j1')).toEqual(eventos);
    expect(motor.eventosPara(eventos, 'j2')).toEqual(eventos);
    expect(motor.eventosPara(eventos, 'j3')).toEqual([publico]);
  });

  it('todos cumplen su esquema en una partida entera', () => {
    let estado = nueva(4, 5);
    while (estado.fase === 'enCurso') {
      const vista = motor.vistaPara(estado, estado.turno.jugadorId);
      const paso = hacer(estado, motor.elegirAccionBot(vista));
      for (const e of paso.eventos) expect(esquemaEvento.parse(e)).toEqual(e);
      estado = paso.estado;
    }
  });
});

describe('pactos', () => {
  it('todavía no están disponibles', () => {
    const estado = nueva(4);
    const r = motor.aplicarDiplomacia(estado, 'j1', {
      tipo: 'proponer',
      para: 'j2',
      pacto: 'alianza',
    });
    expect(r).toMatchObject({ ok: false, error: { codigo: 'pactosNoDisponibles' } });
    expect(motor.elegirDiplomaciaBot(motor.vistaPara(estado, 'j1'))).toBeNull();
  });
});

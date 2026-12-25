import { esquemaEvento, esquemaVista, type Evento, type Propuesta } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { evento, hacer, idDe, nueva, reparto, terminar } from './ayudas';

const propuesta: Propuesta = {
  id: 'p1',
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
      for (const clave of ['semilla', 'siguienteId', 'reparto']) expect(vista).not.toHaveProperty(clave);
    }
  });

  it('solo incluye las propuestas propias', () => {
    const estado = { ...nueva(4), propuestas: [propuesta] };
    expect(motor.vistaPara(estado, 'j1').propuestas).toEqual([propuesta]);
    expect(motor.vistaPara(estado, 'j2').propuestas).toEqual([propuesta]);
    expect(motor.vistaPara(estado, 'j3').propuestas).toEqual([]);
  });

  it('calcula los totales, y las tropas por turno coinciden con las que recibe', () => {
    // Siberia y Australia dan 2; Indonesia y Filipinas, 1. Oceanía entera, 2 más.
    const estado = reparto(4, [
      ['groenlandia'],
      ['siberia', 'australia', 'indonesia-y-filipinas'],
      ['argentina-y-chile'],
    ]);
    const vista = motor.vistaPara(estado, idDe(estado, 0));
    expect(vista.jugadores[1]).toMatchObject({
      numTerritorios: 3,
      numTropas: 15,
      tropasPorTurno: 7,
      continentes: ['oceania'],
    });
    expect(evento(terminar(estado).eventos, 'turnoIniciado')).toMatchObject({
      jugadorId: idDe(estado, 1),
      tropas: 7,
    });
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
      const paso = hacer(estado, motor.elegirAccionBot(vista, estado.semilla));
      for (const e of paso.eventos) expect(esquemaEvento.parse(e)).toEqual(e);
      estado = paso.estado;
    }
  });
});

import { CONTINENTES, TERRITORIO_IDS, type EstadoPartida } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { con, conJugador, hacer, idDe, nueva, reparto } from './ayudas';

const decidir = (estado: EstadoPartida) =>
  motor.elegirAccionBot(motor.vistaPara(estado, estado.turno.jugadorId), estado.semilla);

describe('bot', () => {
  it('juega partidas completas con acciones válidas y sin eternizarse', () => {
    for (const cuantos of [2, 4]) {
      for (let semilla = 0; semilla < 15; semilla++) {
        let estado = nueva(cuantos, semilla);
        let pasos = 0;
        while (estado.fase === 'enCurso') {
          estado = hacer(estado, decidir(estado)).estado;
          expect(++pasos).toBeLessThan(2000);
          for (const id of TERRITORIO_IDS) {
            expect(estado.territorios[id].tropas).toBeGreaterThanOrEqual(1);
          }
        }
        expect(estado.resultado).not.toBeNull();
      }
    }
  });

  it('decide siempre lo mismo ante la misma vista y la misma semilla, pero cambia con ella', () => {
    const jugar = (semilla: number) => {
      // Mismo reparto de asientos: solo cambia la semilla que recibe el bot.
      let estado = { ...nueva(4), semilla };
      while (estado.fase === 'enCurso') estado = hacer(estado, decidir(estado)).estado;
      return JSON.stringify(estado.territorios);
    };
    expect(jugar(1)).toBe(jugar(1));
    expect(new Set([1, 2, 3, 4, 5].map(jugar)).size).toBe(5);
  });

  const base = (tropasNuevas = 0) =>
    conJugador(
      reparto(4, [['groenlandia', 'canada-este'], ['siberia'], ['argentina-y-chile']]),
      0,
      { tropasNuevas },
    );

  it('conquista cuando le llegan las tropas, mandando solo las necesarias', () => {
    const estado = con(base(), { groenlandia: { tropas: 14 }, 'canada-este': { tropas: 1 } });
    // paises-nordicos cuesta 6. Desde groenlandia no hay otro enemigo: las 13 libres se adelantan.
    expect(decidir(estado)).toEqual({
      tipo: 'atacar',
      origen: 'groenlandia',
      destino: 'paises-nordicos',
      tropas: 13,
    });
    const conMas = con(base(), {
      'canada-este': { tropas: 14 },
      'alaska-y-canada-oeste': { tropas: 1 },
    });
    expect(decidir(conMas)).toEqual({
      tipo: 'atacar',
      origen: 'canada-este',
      destino: 'alaska-y-canada-oeste',
      tropas: 2,
    });
  });

  it('si le faltan tropas y le quedan nuevas, refuerza y ataca', () => {
    // alaska-y-canada-oeste cuesta 6 y canada-este tiene 4 libres.
    const estado = con(base(2), {
      groenlandia: { tropas: 1 },
      'ee-uu-este': { tropas: 30 },
      'islas-britanicas': { tropas: 30 },
    });
    const accion = decidir(estado);
    expect(accion).toEqual({ tipo: 'reforzar', territorio: 'canada-este', tropas: 2 });
    expect(decidir(hacer(estado, accion).estado)).toMatchObject({
      tipo: 'atacar',
      destino: 'alaska-y-canada-oeste',
    });
  });

  it('usa todas las tropas nuevas antes de terminar y termina si no hay nada útil que hacer', () => {
    let estado = base(1);
    expect(decidir(estado).tipo).toBe('reforzar');
    estado = con(base(), { groenlandia: { tropas: 1 }, 'canada-este': { tropas: 1 } });
    expect(decidir(estado)).toEqual({ tipo: 'terminarTurno' });
  });

  it('completa un continente propio o rompe uno ajeno antes que conquistar algo igual de caro', () => {
    // Desde brasil, colombia-y-venezuela completa América del Sur; desde colombia-y-venezuela, mexico-y-centroamerica rompe la del Norte. Todo cuesta 6.
    const completar = con(
      reparto(4, [['argentina-y-chile', 'peru-y-bolivia', 'brasil'], ['siberia'], ['groenlandia']]),
      {
        brasil: { tropas: 7 },
        'peru-y-bolivia': { tropas: 1 },
        'argentina-y-chile': { tropas: 1 },
      },
    );
    expect(decidir(completar)).toMatchObject({ tipo: 'atacar', destino: 'colombia-y-venezuela' });
    const romper = con(
      reparto(4, [
        ['colombia-y-venezuela'],
        CONTINENTES.norteamerica.territorios.slice(),
        ['australia'],
        ['siberia'],
      ]),
      { 'colombia-y-venezuela': { tropas: 7 } },
    );
    expect(decidir(romper)).toMatchObject({ tipo: 'atacar', destino: 'mexico-y-centroamerica' });
  });

  it('fuera de su turno solo propone terminar', () => {
    const estado = nueva(4);
    const vista = motor.vistaPara(estado, idDe(estado, 1));
    expect(motor.elegirAccionBot(vista, 1)).toEqual({ tipo: 'terminarTurno' });
  });
});

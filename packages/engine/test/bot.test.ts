import { MAPA, TERRITORIO_IDS, type EstadoPartida } from '@fronteras/shared';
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
            expect(estado.territorios[id].tropas).toBeGreaterThanOrEqual(MAPA[id].poblacion);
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

  const base = (porColocar = 0) =>
    conJugador(reparto(4, [['no-a', 'no-b'], ['ne-a'], ['so-a']]), 0, { porColocar });

  it('conquista cuando le llegan las tropas, mandando solo las necesarias', () => {
    const estado = con(base(), { 'no-a': { tropas: 14 }, 'no-b': { tropas: 2 } });
    // no-d cuesta 7. Desde no-a no hay otro enemigo: las 11 libres se adelantan.
    expect(decidir(estado)).toEqual({
      tipo: 'atacar',
      origen: 'no-a',
      destino: 'no-d',
      tropas: 11,
    });
    const conMas = con(base(), { 'no-b': { tropas: 14 }, 'no-c': { tropas: 1 } });
    expect(decidir(conMas)).toEqual({
      tipo: 'atacar',
      origen: 'no-b',
      destino: 'no-c',
      tropas: 2,
    });
  });

  it('si le faltan tropas y las tiene por colocar, las coloca y ataca', () => {
    // no-c cuesta 6 y no-b tiene 3 libres.
    const estado = con(base(3), { 'no-a': { tropas: 3 }, 'no-e': { tropas: 30 } });
    const accion = decidir(estado);
    expect(accion).toEqual({ tipo: 'colocar', territorio: 'no-b', tropas: 3 });
    expect(decidir(hacer(estado, accion).estado)).toMatchObject({
      tipo: 'atacar',
      destino: 'no-c',
    });
  });

  it('coloca todo antes de terminar y termina si no hay nada útil que hacer', () => {
    let estado = base(1);
    expect(decidir(estado).tipo).toBe('colocar');
    estado = con(base(), { 'no-a': { tropas: 3 }, 'no-b': { tropas: 2 } });
    expect(decidir(estado)).toEqual({ tipo: 'terminarTurno' });
  });

  it('fuera de su turno solo propone terminar', () => {
    const estado = nueva(4);
    const vista = motor.vistaPara(estado, idDe(estado, 1));
    expect(motor.elegirAccionBot(vista, 1)).toEqual({ tipo: 'terminarTurno' });
  });
});

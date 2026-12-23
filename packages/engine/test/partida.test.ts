import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  esquemaEstado,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { crearPartidaEn } from '../src/partida';
import { evento, hacer, idDe, nueva, participantes, terminar, tipos } from './ayudas';

describe('preparación', () => {
  it.each([2, 4] as const)('reparte los territorios con %i jugadores', (cuantos) => {
    const estado = nueva(cuantos);
    expect(() => esquemaEstado.parse(estado)).not.toThrow();
    expect(estado.jugadores.map((j) => j.asiento)).toEqual([...Array(cuantos).keys()]);

    CUADRANTES_POR_JUGADORES[cuantos].forEach((cuadrante, asiento) => {
      const { id } = estado.jugadores[asiento]!;
      const propios = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === id);
      expect(propios).toEqual(['a', 'b', 'd', 'e'].map((p) => `${cuadrante}-${p}`));
      expect(propios.map((t) => estado.territorios[t].tropas)).toEqual([6, 5, 5, 4]);
    });
    const neutrales = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === null);
    expect(neutrales).toHaveLength(24 - 4 * cuantos);
  });

  it('da a los neutrales su población más 1', () => {
    const { territorios } = nueva(2);
    expect(territorios['no-f']).toEqual({ id: 'no-f', dueno: null, tropas: 4, agotadas: 0 });
    expect(territorios['ne-a']).toMatchObject({ dueno: null, tropas: 4 });
    expect(territorios['ne-e']).toMatchObject({ dueno: null, tropas: 2 });
  });

  it('deja aplicado el inicio de turno del primero y no el de los demás', () => {
    const { estado, eventos } = motor.crearPartida({
      semilla: 3,
      participantes: participantes(4),
    });
    expect(tipos(eventos)).toEqual(['partidaIniciada', 'turnoIniciado']);
    // 3 + 2 + 2 + 1 de población son 4 tropas, y el primero de cuatro recibe 1 más.
    expect(eventos[1]).toMatchObject({ jugadorId: idDe(estado, 0), ronda: 1, tropas: 5 });
    expect(estado.jugadores.map((j) => j.porColocar)).toEqual([5, 0, 0, 0]);
  });

  it('compensa el orden solo en el primer turno', () => {
    const recibidas = (cuantos: 2 | 4) => {
      let { estado, eventos } = motor.crearPartida({
        semilla: 3,
        participantes: participantes(cuantos),
      });
      return Array.from({ length: cuantos * 2 }, () => {
        const tropas = evento(eventos, 'turnoIniciado')!.tropas;
        ({ estado, eventos } = terminar(estado));
        return tropas;
      });
    };
    expect(recibidas(2)).toEqual([4, 5, 4, 4]);
    expect(recibidas(4)).toEqual([5, 4, 4, 4, 4, 4, 4, 4]);
  });

  it('puede intercambiar los cuadrantes sin cambiar los asientos ni sus tropas', () => {
    const opciones = { semilla: 3, participantes: participantes(2) };
    const normal = motor.crearPartida(opciones).estado;
    const inversa = crearPartidaEn(['se', 'no'], opciones).estado;
    expect(crearPartidaEn(['no', 'se'], opciones).estado).toEqual(normal);
    expect(inversa.jugadores.map((j) => j.id)).toEqual(normal.jugadores.map((j) => j.id));
    expect(inversa.territorios['no-a']).toEqual({ ...normal.territorios['se-a'], id: 'no-a' });
    expect(inversa.territorios['se-a']).toEqual({ ...normal.territorios['no-a'], id: 'se-a' });
  });

  it('sortea los asientos con la semilla', () => {
    const primeros = new Set(
      Array.from({ length: 40 }, (_, semilla) => idDe(nueva(4, semilla), 0)),
    );
    expect(primeros.size).toBe(4);
  });

  it('rechaza un número de participantes imposible o identificadores repetidos', () => {
    expect(() => motor.crearPartida({ semilla: 1, participantes: participantes(1) })).toThrow();
    expect(() => motor.crearPartida({ semilla: 1, participantes: participantes(5) })).toThrow();
    const [uno] = participantes(1);
    expect(() => motor.crearPartida({ semilla: 1, participantes: [uno!, uno!] })).toThrow();
  });
});

describe('determinismo', () => {
  function jugarConBots(semilla: number) {
    const historial: unknown[] = [];
    let { estado, eventos } = motor.crearPartida({ semilla, participantes: participantes(4) });
    historial.push(eventos);
    while (estado.fase === 'enCurso') {
      const vista = motor.vistaPara(estado, estado.turno.jugadorId);
      ({ estado, eventos } = hacer(estado, motor.elegirAccionBot(vista, semilla)));
      historial.push(eventos);
    }
    return { estado, historial };
  }

  it('la misma semilla y las mismas acciones dan el mismo resultado', () => {
    expect(jugarConBots(42)).toEqual(jugarConBots(42));
    expect(jugarConBots(42).historial).not.toEqual(jugarConBots(43).historial);
  });

  it('se puede continuar desde un estado guardado como JSON', () => {
    const estado = nueva(4);
    const accion = { tipo: 'atacar', origen: 'no-b', destino: 'no-c', tropas: 3 } as const;
    expect(hacer(JSON.parse(JSON.stringify(estado)), accion)).toEqual(hacer(estado, accion));
  });
});

it('usa las constantes de balance, sin duplicarlas', () => {
  expect(nueva(4).territorios['ne-a'].tropas).toBe(
    MAPA['ne-a'].poblacion + BALANCE.inicio.extraPropio,
  );
});

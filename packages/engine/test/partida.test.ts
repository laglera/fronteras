import {
  BALANCE,
  MAPA,
  SALIDAS,
  SALIDAS_POR_JUGADORES,
  TERRITORIO_IDS,
  esquemaEstado,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { crearPartidaEn } from '../src/partida';
import { con, evento, hacer, idDe, nueva, participantes, terminar, tipos } from './ayudas';

describe('preparación', () => {
  it.each([2, 4] as const)('reparte los territorios con %i jugadores', (cuantos) => {
    const estado = nueva(cuantos);
    expect(() => esquemaEstado.parse(estado)).not.toThrow();
    expect(estado.jugadores.map((j) => j.asiento)).toEqual([...Array(cuantos).keys()]);

    SALIDAS_POR_JUGADORES[cuantos].forEach((salida, asiento) => {
      const { id } = estado.jugadores[asiento]!;
      const propios = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === id);
      expect([...propios].sort()).toEqual([...SALIDAS[salida]].sort());
      expect(propios.map((t) => estado.territorios[t].tropas)).toEqual([5, 5, 5, 5]);
    });
    const neutrales = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === null);
    expect(neutrales).toHaveLength(32 - 4 * cuantos);
  });

  it('defiende mejor a los neutrales grandes, y a todos un poco más con cuatro jugadores', () => {
    const dos = nueva(2).territorios;
    expect(dos['islas-britanicas']).toEqual({
      id: 'islas-britanicas',
      dueno: null,
      tropas: 2,
      agotadas: 0,
    });
    expect(dos.magreb).toMatchObject({ dueno: null, tropas: 3 });
    expect(dos.siberia).toMatchObject({ dueno: null, tropas: 4 });
    expect(nueva(4).territorios['islas-britanicas']).toMatchObject({ dueno: null, tropas: 6 });
  });

  it('deja aplicado el inicio de turno del primero y no el de los demás', () => {
    const { estado, eventos } = motor.crearPartida({
      semilla: 3,
      participantes: participantes(4),
    });
    expect(tipos(eventos)).toEqual(['partidaIniciada', 'turnoIniciado']);
    // 3 + 3 + 2 + 3 de terreno son 2 tropas, y el primero de cuatro sale con 2 más.
    expect(eventos[1]).toEqual({
      tipo: 'turnoIniciado',
      jugadorId: idDe(estado, 0),
      ronda: 1,
      tropas: 4,
      porTerreno: 2,
      continentes: [],
    });
    expect(estado.jugadores.map((j) => j.tropasNuevas)).toEqual([4, 0, 0, 0]);
  });

  it('iguala las salidas solo en el primer turno', () => {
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
    expect(recibidas(2)).toEqual([3, 4, 2, 2]);
    expect(recibidas(4)).toEqual([4, 5, 5, 5, 2, 1, 2, 2]);
  });

  it.each([2, 4] as const)('con %i, todos pueden conquistar algo en su primer turno', (cuantos) => {
    let { estado } = motor.crearPartida({ semilla: 3, participantes: participantes(cuantos) });
    for (let i = 0; i < cuantos; i++) {
      const { jugadorId } = estado.turno;
      const { tropasNuevas } = estado.jugadores.find((j) => j.id === jugadorId)!;
      const posibles = TERRITORIO_IDS.filter((id) => estado.territorios[id].dueno === jugadorId)
        .flatMap((origen) => motor.opcionesTerritorio(estado, jugadorId, origen).atacar.destinos)
        .filter(({ coste }) => coste <= BALANCE.inicio.propio - 1 + tropasNuevas);
      expect(posibles.length).toBeGreaterThan(0);
      ({ estado } = terminar(estado));
    }
  });

  it.each([2, 4] as const)('con %i, nadie pierde un territorio antes de jugar', (cuantos) => {
    for (let semilla = 0; semilla < 60; semilla++) {
      let { estado } = motor.crearPartida({ semilla, participantes: participantes(cuantos) });
      const hanJugado = new Set<string>();
      while (hanJugado.size < cuantos) {
        const { jugadorId } = estado.turno;
        hanJugado.add(jugadorId);
        const accion = motor.elegirAccionBot(motor.vistaPara(estado, jugadorId), semilla);
        const r = hacer(estado, accion);
        for (const e of r.eventos)
          if (e.tipo === 'conquista' && e.defensor) expect(hanJugado).toContain(e.defensor);
        estado = r.estado;
      }
    }
  });

  it('puede intercambiar las salidas sin cambiar los asientos ni sus tropas', () => {
    const opciones = { semilla: 3, participantes: participantes(2) };
    const normal = motor.crearPartida(opciones).estado;
    const inversa = crearPartidaEn(['asia', 'africa'], opciones).estado;
    expect(crearPartidaEn(['africa', 'asia'], opciones).estado).toEqual(normal);
    expect(inversa.jugadores.map((j) => j.id)).toEqual(normal.jugadores.map((j) => j.id));
    expect(inversa.territorios.china.dueno).toBe(normal.territorios['africa-austral'].dueno);
    expect(inversa.territorios['africa-austral'].dueno).toBe(normal.territorios.china.dueno);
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
    const estado = con(nueva(4), { 'africa-occidental': { tropas: 9 } });
    const accion = {
      tipo: 'atacar',
      origen: 'africa-occidental',
      destino: 'magreb',
      tropas: 8,
    } as const;
    expect(hacer(JSON.parse(JSON.stringify(estado)), accion)).toEqual(hacer(estado, accion));
  });
});

it('usa las constantes de balance, sin duplicarlas', () => {
  const { territorios } = nueva(4);
  expect(territorios.china.tropas).toBe(BALANCE.inicio.propio);
  expect(territorios.siberia.tropas).toBe(MAPA.siberia.terreno + BALANCE.inicio.extraNeutral[4]);
});

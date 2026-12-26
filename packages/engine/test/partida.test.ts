import {
  BALANCE,
  REPARTOS,
  TERRITORIO_IDS,
  esquemaEstado,
  type EstadoPartida,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { crearPartidaCon } from '../src/partida';
import { evento, hacer, idDe, nueva, participantes, terminar, tipos } from './ayudas';

const deQuien = (estado: EstadoPartida) =>
  TERRITORIO_IDS.map((t) => estado.territorios[t].dueno).join();

describe('preparación', () => {
  it.each([2, 4] as const)('con %i jugadores reparte todo el mapa a partes iguales', (cuantos) => {
    const estado = nueva(cuantos);
    expect(() => esquemaEstado.parse(estado)).not.toThrow();
    expect(estado.jugadores.map((j) => j.asiento)).toEqual([...Array(cuantos).keys()]);
    const { zonas } = REPARTOS[cuantos][estado.reparto]!;
    for (const { id } of estado.jugadores) {
      const suyos = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === id);
      expect(suyos).toHaveLength(32 / cuantos);
      expect(new Set(suyos.map((t) => zonas[TERRITORIO_IDS.indexOf(t)])).size).toBe(1);
      for (const t of suyos) {
        expect(estado.territorios[t].tropas).toBe(BALANCE.inicio.tropas[cuantos]);
      }
    }
  });

  it('deja aplicado el inicio de turno del primero y no el de los demás', () => {
    const { estado, eventos } = motor.crearPartida({ semilla: 3, participantes: participantes(4) });
    expect(tipos(eventos)).toEqual(['partidaIniciada', 'turnoIniciado']);
    const [primero] = estado.jugadores;
    const inicio = evento(eventos, 'turnoIniciado')!;
    expect(inicio).toMatchObject({ jugadorId: primero!.id, ronda: 1, continentes: [] });
    expect(inicio.tropas).toBe(
      inicio.porTerritorios + primero!.salida.turno + primero!.salida.zona,
    );
    expect(estado.jugadores.map((j) => j.tropasNuevas)).toEqual([inicio.tropas, 0, 0, 0]);
  });

  it.each([2, 4] as const)(
    'con %i, las tropas de salida son las de su puesto y su zona, solo en el primer turno',
    (cuantos) => {
      let { estado, eventos } = motor.crearPartida({
        semilla: 3,
        participantes: participantes(cuantos),
      });
      const { zonas, extra } = REPARTOS[cuantos][estado.reparto]!;
      for (const j of estado.jugadores) {
        const suyo = TERRITORIO_IDS.findIndex((t) => estado.territorios[t].dueno === j.id);
        expect(j.salida).toEqual({
          turno: BALANCE.inicio.extraPrimerTurno[cuantos][j.asiento],
          zona: extra[Number(zonas[suyo])],
        });
      }
      for (let i = 0; i < cuantos * 2; i++) {
        const { tropas, porTerritorios } = evento(eventos, 'turnoIniciado')!;
        const { salida } = estado.jugadores[i % cuantos]!;
        expect(tropas - porTerritorios).toBe(i < cuantos ? salida.turno + salida.zona : 0);
        ({ estado, eventos } = terminar(estado));
      }
    },
  );

  it.each([2, 4] as const)('con %i, nadie pierde un territorio en la primera ronda', (cuantos) => {
    for (let semilla = 0; semilla < 40; semilla++) {
      let estado = nueva(cuantos, semilla);
      const inicial = deQuien(estado);
      while (estado.ronda === 1) {
        const vista = motor.vistaPara(estado, estado.turno.jugadorId);
        estado = hacer(estado, motor.elegirAccionBot(vista, semilla)).estado;
      }
      expect(deQuien(estado)).toBe(inicial);
    }
  });

  it('la misma semilla da el mismo reparto, y cambia de una partida a otra', () => {
    expect(nueva(4, 5)).toEqual(nueva(4, 5));
    const mapas = Array.from({ length: 60 }, (_, semilla) => deQuien(nueva(4, semilla)));
    expect(new Set(mapas).size).toBeGreaterThan(50);
  });

  it.each([2, 4] as const)('con %i, no repite el reparto de la partida anterior', (cuantos) => {
    const crear = (semilla: number, repartoAnterior?: number) =>
      motor.crearPartida({ semilla, participantes: participantes(cuantos), repartoAnterior }).estado
        .reparto;
    for (let semilla = 0; semilla < 200; semilla++) {
      const anterior = crear(semilla);
      expect(crear(semilla, anterior)).not.toBe(anterior);
    }
  });

  it('sortea quién recibe cada zona aparte del turno', () => {
    const zonas = new Set<string>();
    for (let semilla = 0; semilla < 80; semilla++) {
      const { estado } = crearPartidaCon(0, { semilla, participantes: participantes(4) });
      const alaska = estado.territorios['alaska-y-canada-oeste'].dueno;
      zonas.add(`${estado.jugadores.findIndex((j) => j.id === alaska)}`);
    }
    expect(zonas.size).toBe(4);
  });

  it('los bots terminan la partida desde cualquier reparto', () => {
    for (const cuantos of [2, 4] as const) {
      REPARTOS[cuantos].forEach((_, reparto) => {
        let { estado } = crearPartidaCon(reparto, {
          semilla: reparto,
          participantes: participantes(cuantos),
        });
        while (estado.fase === 'enCurso') {
          const vista = motor.vistaPara(estado, estado.turno.jugadorId);
          estado = hacer(estado, motor.elegirAccionBot(vista, reparto)).estado;
        }
        expect(estado.ronda).toBeGreaterThan(2);
      });
    }
  }, 60_000);

  it('sortea los asientos con la semilla', () => {
    const primeros = new Set(
      Array.from({ length: 40 }, (_, semilla) => idDe(nueva(4, semilla), 0)),
    );
    expect(primeros.size).toBe(4);
  });

  it('en la primera partida el color va por orden de turno; en la revancha se conserva', () => {
    for (const cuantos of [2, 4] as const) {
      const antes = nueva(cuantos, 5);
      expect(antes.jugadores.map((j) => j.color)).toEqual([...Array(cuantos).keys()]);
      const color = new Map(antes.jugadores.map((j) => [j.id, j.color]));
      const primeros = new Set<string>();
      for (let semilla = 0; semilla < 40; semilla++) {
        const { estado } = motor.crearPartida({
          semilla,
          participantes: participantes(cuantos).map((p) => ({ ...p, color: color.get(p.id) })),
          repartoAnterior: antes.reparto,
        });
        expect(new Map(estado.jugadores.map((j) => [j.id, j.color]))).toEqual(color);
        expect(estado.reparto).not.toBe(antes.reparto);
        primeros.add(estado.jugadores[0]!.id);
      }
      expect(primeros.size).toBe(cuantos);
    }
  });

  it('quien no trae color recibe uno libre', () => {
    const [a, b, c, d] = participantes(4);
    const { estado } = motor.crearPartida({
      semilla: 7,
      participantes: [{ ...a!, color: 3 }, b!, { ...c!, color: 0 }, d!],
    });
    const deId = (id: string) => estado.jugadores.find((j) => j.id === id)!.color;
    expect([deId(a!.id), deId(c!.id)]).toEqual([3, 0]);
    expect([deId(b!.id), deId(d!.id)].sort()).toEqual([1, 2]);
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
    const [propio] = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === idDe(estado, 0));
    const accion = { tipo: 'reforzar', territorio: propio!, tropas: 2 } as const;
    expect(hacer(JSON.parse(JSON.stringify(estado)), accion)).toEqual(hacer(estado, accion));
  });
});

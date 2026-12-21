import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  esquemaEstado,
  type TerritorioId,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { codigo, hacer, idDe, nueva, participantes, reparto, terminar, tipos } from './ayudas';

describe('preparación', () => {
  it.each([2, 3, 4] as const)('reparte los territorios con %i jugadores', (cuantos) => {
    const estado = nueva(cuantos);
    expect(() => esquemaEstado.parse(estado)).not.toThrow();
    expect(estado.jugadores.map((j) => j.asiento)).toEqual([...Array(cuantos).keys()]);

    CUADRANTES_POR_JUGADORES[cuantos].forEach((cuadrante, asiento) => {
      const { id, capital } = estado.jugadores[asiento]!;
      expect(capital).toBe(`${cuadrante}-a`);
      const propios = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === id);
      expect(propios).toEqual(['a', 'b', 'd', 'e'].map((p) => `${cuadrante}-${p}`));
      const extra = cuantos === 2 && asiento === 1 ? 3 : 0;
      expect(propios.map((t) => estado.territorios[t].tropas)).toEqual([8 + extra, 3, 3, 3]);
    });
    const neutrales = TERRITORIO_IDS.filter((t) => estado.territorios[t].dueno === null);
    expect(neutrales).toHaveLength(24 - 4 * cuantos);
  });

  it('da a los neutrales su guarnición más 1 y lealtad 60', () => {
    const { territorios } = nueva(2);
    expect(territorios['no-f']).toMatchObject({ dueno: null, tropas: 4, lealtad: 60 });
    expect(territorios['ne-a']).toMatchObject({ dueno: null, tropas: 4, poblacion: 12 });
    expect(territorios['ne-e']).toMatchObject({ dueno: null, tropas: 2, poblacion: 4 });
  });

  it('deja aplicado el inicio de turno del primero y no el de los demás', () => {
    const { estado, eventos } = motor.crearPartida({
      semilla: 3,
      participantes: participantes(3),
    });
    expect(tipos(eventos)).toEqual(['partidaIniciada', 'turnoIniciado']);
    // Oro: 12, 8, 7 y 4 de población con lealtad 85 → 5 + 3 + 2 + 1.
    // Comida: 4 + 4 + 3 + 1 − ceil(17 / 2) = 3, y 4 de crecimiento.
    expect(eventos[1]).toMatchObject({ jugadorId: idDe(estado, 0), ronda: 1, oro: 11, comida: 3 });
    expect(estado.jugadores[0]).toMatchObject({ oro: 21, comida: 9 });
    expect(estado.territorios['no-a']).toMatchObject({ lealtad: 85, poblacion: 13 });
    expect(estado.jugadores[1]).toMatchObject({ oro: 10, comida: 10 });
    expect(estado.territorios['ne-a']).toMatchObject({ lealtad: 80, poblacion: 12 });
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

describe('primer jugador de 2', () => {
  const ataque = { tipo: 'atacar', origen: 'no-b', destino: 'no-c', tropas: 1 } as const;

  it('no ataca en la ronda 1, pero sí en la 2', () => {
    const estado = nueva(2);
    expect(codigo(estado, ataque)).toBe('ataqueProhibidoPrimeraRonda');
    const { atacar } = motor.opcionesTerritorio(estado, idDe(estado, 0), 'no-b');
    expect(atacar.maximo).toBe(0);
    expect(atacar.motivo?.codigo).toBe('ataqueProhibidoPrimeraRonda');

    const ronda2 = terminar(terminar(estado).estado).estado;
    expect(ronda2.ronda).toBe(2);
    expect(codigo(ronda2, ataque)).toBeNull();
  });

  it('el segundo sí ataca en la ronda 1', () => {
    const estado = terminar(nueva(2)).estado;
    expect(codigo(estado, { ...ataque, origen: 'se-b', destino: 'se-c' })).toBeNull();
  });

  it('con 3 jugadores no hay prohibición', () => {
    expect(codigo(nueva(3), ataque)).toBeNull();
  });
});

describe('determinismo', () => {
  function jugarConBots(semilla: number) {
    const historial: unknown[] = [];
    let { estado, eventos } = motor.crearPartida({ semilla, participantes: participantes(4) });
    historial.push(eventos);
    while (estado.fase === 'enCurso') {
      const vista = motor.vistaPara(estado, estado.turno.jugadorId);
      ({ estado, eventos } = hacer(estado, motor.elegirAccionBot(vista)));
      historial.push(eventos);
    }
    return { estado, historial };
  }

  it('la misma semilla y las mismas acciones dan el mismo resultado', () => {
    expect(jugarConBots(42)).toEqual(jugarConBots(42));
    expect(jugarConBots(42).historial).not.toEqual(jugarConBots(43).historial);
  });

  it('se puede continuar desde un estado guardado como JSON', () => {
    const estado = nueva(3);
    const accion = { tipo: 'atacar', origen: 'no-b', destino: 'no-c', tropas: 2 } as const;
    expect(hacer(JSON.parse(JSON.stringify(estado)), accion)).toEqual(hacer(estado, accion));
  });
});

it('usa las constantes de balance, sin duplicarlas', () => {
  expect(nueva(4).territorios['ne-a'].tropas).toBe(BALANCE.inicio.tropasCapital);
  expect(nueva(4).territorios['ne-c'].poblacion).toBe(MAPA['ne-c'].poblacionInicial);
});

describe('cuadrante cerrado con 3 jugadores', () => {
  const ataque = { origen: 'ne-d', destino: 'se-d', tropas: 1 } as const;

  it('no se puede atacar ni aparece entre los destinos', () => {
    const estado = reparto(3, [['ne-a', 'ne-d'], ['no-a'], ['so-a']]);
    const yo = idDe(estado, 0);
    expect(codigo(estado, { tipo: 'atacar', ...ataque })).toBe('territorioCerrado');
    expect(codigo(estado, { ...ataque, tipo: 'mover' })).toBe('territorioCerrado');
    expect(motor.vistaPreviaCombate(estado, yo, ataque)).toMatchObject({ ok: false });
    const { destinos } = motor.opcionesTerritorio(estado, yo, 'ne-d').atacar;
    expect(destinos.map((d) => d.territorio)).toEqual(['ne-e']);
  });

  it('con 2 y 4 jugadores sí se puede atacar', () => {
    for (const cuantos of [2, 4]) {
      const estado = reparto(cuantos, [['ne-a', 'ne-d'], ['no-a'], ['so-a'], ['so-b']].slice(0, cuantos) as TerritorioId[][]);
      estado.ronda = 2;
      expect(codigo(estado, { tipo: 'atacar', ...ataque })).toBeNull();
    }
  });
});

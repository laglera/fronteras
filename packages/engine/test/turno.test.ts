import { describe, expect, it } from 'vitest';
import { con, conJugador, evento, idDe, reparto, terminar, tipos } from './ayudas';

/** Dos jugadores con territorios contiguos a su capital; juega el asiento 0. */
const base = () =>
  reparto(2, [
    ['no-a', 'no-b'],
    ['se-a', 'se-b', 'se-d'],
  ]);

describe('inicio del turno', () => {
  it('traslada la capital perdida al territorio más poblado', () => {
    const estado = conJugador(base(), 1, { capital: null });
    const { estado: fin, eventos } = terminar(
      con(estado, { 'se-b': { poblacion: 11 }, 'se-a': { poblacion: 10 } }),
    );
    expect(fin.jugadores[1]!.capital).toBe('se-b');
    expect(tipos(eventos)).toEqual(['turnoTerminado', 'turnoIniciado', 'capitalTrasladada']);
  });

  it('con la misma población elige siempre el primero del mapa', () => {
    const estado = conJugador(base(), 1, { capital: null });
    const { estado: fin } = terminar(
      con(estado, { 'se-a': { poblacion: 9 }, 'se-b': { poblacion: 9 } }),
    );
    expect(fin.jugadores[1]!.capital).toBe('se-a');
  });

  it('recupera las agotadas y las compras de quien empieza, no las agotadas ajenas', () => {
    const { estado } = terminar(
      con(base(), {
        'no-a': { agotadas: 2, reclutadasEsteTurno: 3 },
        'se-a': { agotadas: 4 },
      }),
    );
    expect(estado.territorios['se-a'].agotadas).toBe(0);
    expect(estado.territorios['no-a']).toMatchObject({ agotadas: 2, reclutadasEsteTurno: 0 });
  });

  it('sube la lealtad 5 con guarnición, la baja 10 sin ella y no pasa de 100', () => {
    const { estado } = terminar(
      con(base(), {
        'se-a': { tropas: 3, poblacion: 12, lealtad: 98 },
        'se-b': { tropas: 1, poblacion: 8, lealtad: 80 },
        'se-d': { tropas: 2, poblacion: 7, lealtad: 80 },
      }),
    );
    expect(estado.territorios['se-a'].lealtad).toBe(100);
    expect(estado.territorios['se-b'].lealtad).toBe(70);
    expect(estado.territorios['se-d'].lealtad).toBe(85);
  });

  it('da oro según población y lealtad ya actualizada', () => {
    const { estado, eventos } = terminar(
      con(base(), {
        'se-a': { poblacion: 12, lealtad: 95 }, // 12 × 100 / 200 = 6
        'se-b': { poblacion: 8, lealtad: 80 }, // 8 × 85 / 200 = 3,4
        'se-d': { poblacion: 7, lealtad: 80 }, // 7 × 85 / 200 = 2,9
      }),
    );
    expect(evento(eventos, 'turnoIniciado')?.oro).toBe(11);
    expect(estado.jugadores[1]!.oro).toBe(21);
  });

  it('suma la producción, resta el mantenimiento redondeado hacia arriba y lo que se gasta en crecer', () => {
    const inicial = con(base(), {
      'se-a': { tropas: 5, poblacion: 16 },
      'se-b': { tropas: 5, poblacion: 12 },
      'se-d': { tropas: 5, poblacion: 10 },
    });
    const { estado, eventos } = terminar(inicial);
    // Solo «se-d» puede crecer: las otras dos están al máximo.
    expect(evento(eventos, 'turnoIniciado')?.comida).toBe(4 + 4 + 3 - 8 - 1);
    expect(estado.jugadores[1]!.comida).toBe(inicial.jugadores[1]!.comida + 2);
  });
});

describe('revuelta', () => {
  it('con lealtad menor de 20 pasa a neutral; con 20 justos, no', () => {
    const { estado, eventos } = terminar(
      con(base(), {
        'se-b': { tropas: 0, poblacion: 9, lealtad: 29, agotadas: 0 },
        'se-d': { tropas: 0, poblacion: 7, lealtad: 30 },
      }),
    );
    expect(estado.territorios['se-b']).toMatchObject({
      dueno: null,
      tropas: 3,
      agotadas: 0,
      lealtad: 60,
      poblacion: 9,
    });
    expect(estado.territorios['se-d']).toMatchObject({ dueno: idDe(estado, 1), lealtad: 20 });
    expect(eventos.filter((e) => e.tipo === 'revuelta')).toHaveLength(1);
  });

  it('la subida por guarnición llega a tiempo de evitarla', () => {
    const { estado } = terminar(con(base(), { 'se-b': { tropas: 5, lealtad: 15 } }));
    expect(estado.territorios['se-b']).toMatchObject({ dueno: idDe(estado, 1), lealtad: 20 });
  });

  it('puede llevarse la capital, que no se repone hasta el turno siguiente', () => {
    const inicial = con(base(), { 'se-a': { tropas: 0, lealtad: 20 } });
    const { estado, eventos } = terminar(inicial);
    expect(tipos(eventos)).toEqual([
      'turnoTerminado',
      'turnoIniciado',
      'revuelta',
      'capitalPerdida',
    ]);
    expect(estado.jugadores[1]).toMatchObject({ capital: null, eliminado: false });
    expect(estado.turno.jugadorId).toBe(idDe(estado, 1));

    const despues = terminar(terminar(estado).estado);
    expect(despues.estado.jugadores[1]!.capital).toBe('se-b');
  });

  it('si elimina a quien empieza, juega el siguiente', () => {
    const inicial = con(reparto(4, [['no-a'], ['ne-a'], ['so-a']]), {
      'ne-a': { tropas: 0, lealtad: 10 },
    });
    const { estado, eventos } = terminar(inicial);
    expect(estado.jugadores[1]).toMatchObject({ eliminado: true, capital: null });
    expect(tipos(eventos)).toEqual([
      'turnoTerminado',
      'turnoIniciado',
      'revuelta',
      'capitalPerdida',
      'jugadorEliminado',
      'turnoIniciado',
    ]);
    expect(estado).toMatchObject({ fase: 'enCurso', ronda: 1, turno: { numero: 3 } });
    expect(estado.turno.jugadorId).toBe(idDe(estado, 2));

    // Y el orden se mantiene en la ronda siguiente, sin turnos del eliminado.
    const ronda2 = terminar(estado).estado;
    expect(ronda2.ronda).toBe(2);
    expect(terminar(ronda2).estado.turno.jugadorId).toBe(idDe(estado, 2));
  });

  it('si elimina al último de la ronda, sube la ronda', () => {
    const inicial = con(reparto(4, [['no-a'], ['ne-a'], ['so-a']]), {
      'so-a': { tropas: 0, lealtad: 10 },
    });
    const { estado } = terminar(terminar(inicial).estado);
    expect(estado).toMatchObject({ ronda: 2, turno: { jugadorId: idDe(estado, 0) } });
  });

  it('si solo deja un jugador, la partida termina', () => {
    const inicial = con(reparto(2, [['no-a'], ['se-a']]), { 'se-a': { tropas: 0, lealtad: 10 } });
    const { estado, eventos } = terminar(inicial);
    expect(estado.fase).toBe('terminada');
    expect(estado.resultado).toMatchObject({ ganador: idDe(estado, 0), motivo: 'ultimoEnPie' });
    expect(eventos.at(-1)?.tipo).toBe('partidaTerminada');
  });

  it('si elimina al último de la ronda final, gana por puntos otro de los que quedan', () => {
    const inicial = con(reparto(4, [['no-a', 'no-b'], ['ne-a'], ['so-a']]), {
      'so-a': { tropas: 0, lealtad: 10 },
    });
    inicial.ronda = 10;
    const { estado } = terminar(terminar(inicial).estado);
    expect(estado).toMatchObject({ fase: 'terminada', ronda: 10 });
    expect(estado.resultado).toMatchObject({ ganador: idDe(estado, 0), motivo: 'puntos' });
  });
});

describe('hambre', () => {
  it('deja la comida a 0 y quita lealtad y tropas', () => {
    const inicial = conJugador(
      con(base(), {
        'se-a': { tropas: 35, lealtad: 80 },
        'se-b': { tropas: 5, lealtad: 80 },
        'se-d': { tropas: 1, poblacion: 4, lealtad: 80 },
      }),
      1,
      { comida: 9 },
    );
    // Producción 11, mantenimiento ceil(41 / 2) = 21: faltan 10 y solo hay 9.
    const { estado, eventos } = terminar(inicial);
    expect(estado.jugadores[1]!.comida).toBe(0);
    expect(estado.territorios['se-a']).toMatchObject({ tropas: 32, lealtad: 75, poblacion: 12 });
    expect(estado.territorios['se-b']).toMatchObject({ tropas: 4, lealtad: 75 });
    expect(estado.territorios['se-d']).toMatchObject({ tropas: 1, lealtad: 75 });
    expect(evento(eventos, 'hambre')?.tropasPerdidas).toBe(4);
  });

  it('no la hay si la comida se queda justo en 0', () => {
    const inicial = conJugador(con(base(), { 'se-a': { tropas: 32 } }), 1, { comida: 10 });
    const { estado, eventos } = terminar(inicial);
    expect(estado.jugadores[1]!.comida).toBe(0);
    expect(evento(eventos, 'hambre')).toBeUndefined();
  });
});

describe('crecimiento', () => {
  it('gasta 1 de comida por territorio, de más a menos población', () => {
    const inicial = conJugador(
      con(base(), {
        'se-a': { poblacion: 6 },
        'se-b': { poblacion: 9 },
        'se-d': { poblacion: 8 },
      }),
      1,
      { comida: 0 },
    );
    // Producción 11 menos ceil(18 / 2) = 2 de comida: solo crecen dos.
    const { estado } = terminar(con(inicial, { 'se-a': { tropas: 8 } }));
    expect(estado.territorios['se-b'].poblacion).toBe(10);
    expect(estado.territorios['se-d'].poblacion).toBe(9);
    expect(estado.territorios['se-a'].poblacion).toBe(6);
    expect(estado.jugadores[1]!.comida).toBe(0);
  });

  it('no crece por encima del máximo ni con lealtad menor de 50', () => {
    const { estado } = terminar(
      con(base(), {
        'se-a': { poblacion: 16 },
        'se-b': { poblacion: 8, lealtad: 44 },
        'se-d': { poblacion: 7, lealtad: 45 },
      }),
    );
    expect(estado.territorios['se-a'].poblacion).toBe(16);
    expect(estado.territorios['se-b'].poblacion).toBe(8);
    expect(estado.territorios['se-d'].poblacion).toBe(8);
  });
});

describe('orden de los turnos', () => {
  it('cuenta turnos y sube la ronda al volver al principio', () => {
    const inicial = reparto(4, [['no-a'], ['ne-a'], ['so-a']]);
    const uno = terminar(inicial).estado;
    expect(uno).toMatchObject({ ronda: 1, turno: { jugadorId: idDe(uno, 1), numero: 2 } });
    expect(uno.jugadores.map((j) => j.turnosTerminados)).toEqual([1, 0, 0, 0]);
    const tres = terminar(terminar(uno).estado).estado;
    expect(tres).toMatchObject({ ronda: 2, turno: { jugadorId: idDe(uno, 0), numero: 4 } });
  });
});

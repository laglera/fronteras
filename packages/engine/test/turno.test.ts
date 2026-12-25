import { describe, expect, it } from 'vitest';
import { con, conJugador, evento, hacer, idDe, reparto, terminar } from './ayudas';

describe('inicio del turno', () => {
  it('da 2 tropas por territorio grande, 1 por pequeño y las de cada continente', () => {
    // 2 + 1 + 1 y las 2 de Oceanía entera.
    const { estado, eventos } = terminar(
      reparto(2, [['groenlandia'], ['australia', 'indonesia-y-filipinas', 'indochina']]),
    );
    expect(evento(eventos, 'turnoIniciado')).toMatchObject({
      ronda: 2,
      tropas: 6,
      porTerritorios: 4,
      continentes: ['oceania'],
    });
    expect(estado.jugadores[1]!.tropasNuevas).toBe(6);
  });

  it('las de salida solo llegan en la primera ronda', () => {
    const inicial = {
      ...conJugador(reparto(2, [['groenlandia'], ['china']]), 1, { salida: { turno: 7, zona: 3 } }),
      ronda: 1,
    };
    const uno = terminar(inicial);
    expect(evento(uno.eventos, 'turnoIniciado')).toMatchObject({ tropas: 12, porTerritorios: 2 });
    const dos = terminar(terminar(uno.estado).estado);
    expect(evento(dos.eventos, 'turnoIniciado')).toMatchObject({ ronda: 2, tropas: 2 });
  });

  it('un continente al que le falta un territorio no da nada', () => {
    const { eventos } = terminar(
      reparto(2, [['groenlandia', 'indonesia-y-filipinas'], ['australia']]),
    );
    expect(evento(eventos, 'turnoIniciado')).toMatchObject({ continentes: [] });
  });

  it('recupera las agotadas de quien empieza, no las ajenas', () => {
    const { estado } = terminar(
      con(reparto(2, [['groenlandia'], ['australia']]), {
        groenlandia: { agotadas: 2 },
        australia: { agotadas: 4 },
      }),
    );
    expect(estado.territorios['australia'].agotadas).toBe(0);
    expect(estado.territorios['groenlandia'].agotadas).toBe(2);
  });

  it('las tropas sin reforzar no se guardan para el turno siguiente', () => {
    const estado = conJugador(reparto(2, [['brasil', 'argentina-y-chile'], ['australia']]), 0, {
      tropasNuevas: 9,
    });
    const { estado: fin } = terminar(terminar(estado).estado);
    expect(fin.jugadores[0]!.tropasNuevas).toBe(3);
    expect(fin.territorios.brasil.tropas + fin.territorios['argentina-y-chile'].tropas).toBe(19);
  });
});

describe('orden de los turnos', () => {
  it('cuenta turnos y sube la ronda al volver al principio', () => {
    const inicial = reparto(4, [['groenlandia'], ['siberia'], ['argentina-y-chile']]);
    const uno = terminar(inicial).estado;
    expect(uno).toMatchObject({ ronda: 2, turno: { jugadorId: idDe(uno, 1), numero: 2 } });
    expect(uno.jugadores.map((j) => j.turnosTerminados)).toEqual([1, 0, 0, 0]);
    const tres = terminar(terminar(uno).estado).estado;
    expect(tres).toMatchObject({ ronda: 3, turno: { jugadorId: idDe(uno, 0), numero: 4 } });
  });

  it('salta a quien se ha quedado sin territorios', () => {
    const inicial = con(reparto(4, [['groenlandia'], ['canada-este'], ['argentina-y-chile']]), {
      groenlandia: { tropas: 30 },
    });
    const { estado } = hacer(inicial, {
      tipo: 'atacar',
      origen: 'groenlandia',
      destino: 'canada-este',
      tropas: 20,
    });
    const siguiente = terminar(estado).estado;
    expect(siguiente.turno.jugadorId).toBe(idDe(estado, 2));
    expect(terminar(siguiente).estado).toMatchObject({
      ronda: 3,
      turno: { jugadorId: idDe(estado, 0) },
    });
  });
});

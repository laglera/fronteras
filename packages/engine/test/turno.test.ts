import { describe, expect, it } from 'vitest';
import { con, conJugador, evento, hacer, idDe, reparto, terminar } from './ayudas';

describe('inicio del turno', () => {
  it('da 1 tropa por cada 3 de terreno, redondeando hacia abajo, y las de cada continente', () => {
    // 3 + 1 + 1 = 5 de terreno, y Oceanía entera. Al segundo de dos le tocan 2 más de salida.
    const { estado, eventos } = terminar(reparto(2, [['no-a'], ['se-a', 'se-b', 'se-d']]));
    expect(evento(eventos, 'turnoIniciado')).toMatchObject({
      ronda: 1,
      tropas: 4,
      porTerreno: 1,
      continentes: ['oceania'],
    });
    expect(estado.jugadores[1]!.tropasNuevas).toBe(4);
    // En las rondas siguientes ya no.
    const despues = terminar(terminar(estado).estado);
    expect(evento(despues.eventos, 'turnoIniciado')).toMatchObject({ ronda: 2, tropas: 2 });
  });

  it('un continente al que le falta un territorio no da nada', () => {
    const { eventos } = terminar(reparto(2, [['no-a', 'se-b'], ['se-a']]));
    expect(evento(eventos, 'turnoIniciado')).toMatchObject({ continentes: [] });
  });

  it('recupera las agotadas de quien empieza, no las ajenas', () => {
    const { estado } = terminar(
      con(reparto(2, [['no-a'], ['se-a']]), { 'no-a': { agotadas: 2 }, 'se-a': { agotadas: 4 } }),
    );
    expect(estado.territorios['se-a'].agotadas).toBe(0);
    expect(estado.territorios['no-a'].agotadas).toBe(2);
  });

  it('las tropas sin reforzar no se guardan para el turno siguiente', () => {
    const estado = conJugador(reparto(2, [['no-a'], ['se-a']]), 0, { tropasNuevas: 9 });
    const { estado: fin } = terminar(terminar(estado).estado);
    expect(fin.jugadores[0]!.tropasNuevas).toBe(1);
    expect(fin.territorios['no-a'].tropas).toBe(14);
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

  it('salta a quien se ha quedado sin territorios', () => {
    const inicial = con(reparto(4, [['no-a'], ['no-b'], ['so-a']]), { 'no-a': { tropas: 30 } });
    const { estado } = hacer(inicial, {
      tipo: 'atacar',
      origen: 'no-a',
      destino: 'no-b',
      tropas: 20,
    });
    const siguiente = terminar(estado).estado;
    expect(siguiente.turno.jugadorId).toBe(idDe(estado, 2));
    expect(terminar(siguiente).estado).toMatchObject({
      ronda: 2,
      turno: { jugadorId: idDe(estado, 0) },
    });
  });
});

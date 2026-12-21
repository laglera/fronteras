import { TERRITORIO_IDS, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { codigo, con, hacer, idDe, reparto, terminar, tipos } from './ayudas';

const atacarB = { tipo: 'atacar', origen: 'no-a', destino: 'no-b', tropas: 25 } as const;

describe('final inmediato', () => {
  it('conquistar el último territorio elimina al jugador y la partida sigue', () => {
    const { estado, eventos } = hacer(
      con(reparto(4, [['no-a'], ['no-b'], ['so-a']]), { 'no-a': { tropas: 30 } }),
      atacarB,
    );
    expect(tipos(eventos)).toEqual(['combate', 'capitalPerdida', 'jugadorEliminado']);
    expect(estado.jugadores[1]).toMatchObject({ eliminado: true, capital: null });
    expect(estado.fase).toBe('enCurso');
    // Ya no le toca, pero puede seguir mirando.
    expect(terminar(estado).estado.turno.jugadorId).toBe(idDe(estado, 2));
    expect(motor.vistaPara(estado, idDe(estado, 1)).yo).toBe(idDe(estado, 1));
  });

  it('gana quien queda como único jugador con territorios', () => {
    const { estado, eventos } = hacer(
      { ...con(reparto(2, [['no-a'], ['no-b']]), { 'no-a': { tropas: 30 } }), ronda: 2 },
      atacarB,
    );
    expect(eventos.at(-1)?.tipo).toBe('partidaTerminada');
    expect(estado).toMatchObject({
      fase: 'terminada',
      resultado: { ganador: idDe(estado, 0), motivo: 'ultimoEnPie' },
    });
    expect(codigo(estado, { tipo: 'terminarTurno' })).toBe('partidaTerminada');
  });

  it('gana al instante con 15 territorios, no con 14', () => {
    const conTerritorios = (cuantos: number) => {
      const disponibles = TERRITORIO_IDS.filter((t) => t !== 'no-b' && !t.startsWith('se'));
      const mios: TerritorioId[] = disponibles.slice(0, cuantos);
      const partida = con(reparto(4, [mios, ['no-b', 'se-a'], ['se-b']]), {
        'no-a': { tropas: 30 },
      });
      return hacer(partida, atacarB).estado;
    };
    expect(conTerritorios(13).fase).toBe('enCurso');
    const fin = conTerritorios(14);
    expect(fin.resultado).toMatchObject({ ganador: idDe(fin, 0), motivo: 'dominio' });
    expect(fin.resultado?.clasificacion[0]).toMatchObject({ territorios: 15 });
  });
});

describe('final por puntos', () => {
  /** Cierra la ronda 10 con el reparto dado; juega el último asiento. */
  function ultimaRonda(duenos: TerritorioId[][], cambios: Parameters<typeof con>[1] = {}) {
    const estado = con(reparto(duenos.length, duenos), cambios);
    estado.ronda = 10;
    estado.turno.jugadorId = idDe(estado, duenos.length - 1);
    return terminar(estado).estado;
  }

  it('suma 3 por territorio y 1 por cada 3 de población', () => {
    const fin = ultimaRonda([['no-a'], ['ne-a', 'ne-b']]);
    expect(fin).toMatchObject({ fase: 'terminada', ronda: 10 });
    expect(fin.resultado).toEqual({
      ganador: idDe(fin, 1),
      motivo: 'puntos',
      clasificacion: [
        { jugadorId: idDe(fin, 1), puntos: 12, territorios: 2, tropas: 10 },
        { jugadorId: idDe(fin, 0), puntos: 7, territorios: 1, tropas: 5 },
      ],
    });
  });

  it('no termina antes de que acabe la ronda 10', () => {
    const estado = reparto(2, [['no-a'], ['ne-a']]);
    estado.ronda = 9;
    const diez = terminar(terminar(estado).estado).estado;
    expect(diez).toMatchObject({ fase: 'enCurso', ronda: 10 });
    expect(terminar(diez).estado.fase).toBe('enCurso');
  });

  it('desempata por territorios', () => {
    const fin = ultimaRonda([['no-a'], ['ne-a', 'ne-b']], {
      'no-a': { poblacion: 15, tropas: 50 }, // 3 + 5
      'ne-a': { poblacion: 3 },
      'ne-b': { poblacion: 3 }, // 6 + 2
    });
    expect(fin.resultado).toMatchObject({ ganador: idDe(fin, 1), motivo: 'puntos' });
    expect(fin.resultado?.clasificacion.map((c) => c.puntos)).toEqual([8, 8]);
  });

  it('después, por tropas', () => {
    const fin = ultimaRonda([['no-a'], ['ne-a']], { 'ne-a': { tropas: 6 } });
    expect(fin.resultado?.ganador).toBe(idDe(fin, 1));
  });

  it('y si todo es igual, hay empate', () => {
    const fin = ultimaRonda([['no-a'], ['ne-a'], ['so-b'], ['se-b']]);
    expect(fin.resultado).toMatchObject({ ganador: null, motivo: 'empate' });
    expect(fin.resultado?.clasificacion).toHaveLength(4);
  });
});

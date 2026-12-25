import { TERRITORIO_IDS, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { codigo, con, hacer, idDe, reparto, terminar, tipos } from './ayudas';

const atacarB = {
  tipo: 'atacar',
  origen: 'groenlandia',
  destino: 'canada-este',
  tropas: 25,
} as const;

describe('final inmediato', () => {
  it('conquistar el último territorio elimina al jugador y la partida sigue', () => {
    const { estado, eventos } = hacer(
      con(reparto(4, [['groenlandia'], ['canada-este'], ['argentina-y-chile']]), {
        groenlandia: { tropas: 30 },
      }),
      atacarB,
    );
    expect(tipos(eventos)).toEqual(['conquista', 'jugadorEliminado']);
    expect(estado.jugadores[1]).toMatchObject({ eliminado: true });
    expect(estado.fase).toBe('enCurso');
    // Ya no le toca, pero puede seguir mirando.
    expect(terminar(estado).estado.turno.jugadorId).toBe(idDe(estado, 2));
    expect(motor.vistaPara(estado, idDe(estado, 1)).yo).toBe(idDe(estado, 1));
  });

  it('gana quien queda como único jugador con territorios', () => {
    const { estado, eventos } = hacer(
      con(reparto(2, [['groenlandia'], ['canada-este']]), { groenlandia: { tropas: 30 } }),
      atacarB,
    );
    expect(eventos.at(-1)?.tipo).toBe('partidaTerminada');
    expect(estado).toMatchObject({
      fase: 'terminada',
      resultado: { ganador: idDe(estado, 0), motivo: 'ultimoEnPie' },
    });
    expect(codigo(estado, { tipo: 'terminarTurno' })).toBe('partidaTerminada');
  });

  it('gana al instante con 18 territorios si juegan 4, no con 17', () => {
    const conTerritorios = (cuantos: number) => {
      const disponibles = TERRITORIO_IDS.filter(
        (t) => !['canada-este', 'australia', 'indonesia-y-filipinas'].includes(t),
      );
      const mios: TerritorioId[] = disponibles.slice(0, cuantos);
      const partida = con(
        reparto(4, [mios, ['canada-este', 'australia'], ['indonesia-y-filipinas']]),
        {
          groenlandia: { tropas: 30 },
        },
      );
      return hacer(partida, atacarB).estado;
    };
    expect(conTerritorios(16).fase).toBe('enCurso');
    const fin = conTerritorios(17);
    expect(fin.resultado).toMatchObject({ ganador: idDe(fin, 0), motivo: 'dominio' });
    expect(fin.resultado?.clasificacion[0]).toMatchObject({ territorios: 18 });
  });
});

describe('meta según cuántos empiezan', () => {
  it('con 2 hacen falta 24', () => {
    const conTerritorios = (cuantos: number) => {
      const mios = TERRITORIO_IDS.filter((t) => t !== 'canada-este' && t !== 'australia');
      const partida = con(reparto(2, [mios.slice(0, cuantos), ['canada-este', 'australia']]), {
        groenlandia: { tropas: 30 },
      });
      return hacer(partida, atacarB).estado.fase;
    };
    expect(conTerritorios(22)).toBe('enCurso');
    expect(conTerritorios(23)).toBe('terminada');
  });
});

describe('final por rondas', () => {
  /** Cierra la ronda 10 con el reparto dado; juega el último asiento. */
  function ultimaRonda(duenos: TerritorioId[][], cambios: Parameters<typeof con>[1] = {}) {
    const estado = con(reparto(duenos.length, duenos), cambios);
    estado.ronda = 10;
    estado.turno.jugadorId = idDe(estado, duenos.length - 1);
    return terminar(estado).estado;
  }

  it('gana quien tenga más territorios, aunque tenga menos tropas', () => {
    const fin = ultimaRonda([['groenlandia'], ['siberia', 'lejano-oriente']], {
      groenlandia: { tropas: 50 },
    });
    expect(fin).toMatchObject({ fase: 'terminada', ronda: 10 });
    expect(fin.resultado).toEqual({
      ganador: idDe(fin, 1),
      motivo: 'rondas',
      clasificacion: [
        { jugadorId: idDe(fin, 1), territorios: 2, tropas: 10 },
        { jugadorId: idDe(fin, 0), territorios: 1, tropas: 50 },
      ],
    });
  });

  it('no termina antes de que acabe la ronda 10', () => {
    const estado = reparto(2, [['groenlandia'], ['siberia']]);
    estado.ronda = 9;
    const diez = terminar(terminar(estado).estado).estado;
    expect(diez).toMatchObject({ fase: 'enCurso', ronda: 10 });
    expect(terminar(diez).estado.fase).toBe('enCurso');
  });

  it('desempata por tropas', () => {
    const fin = ultimaRonda([['groenlandia'], ['siberia']], { siberia: { tropas: 6 } });
    expect(fin.resultado?.ganador).toBe(idDe(fin, 1));
  });

  it('y si todo es igual, hay empate', () => {
    const fin = ultimaRonda([['groenlandia'], ['siberia'], ['brasil'], ['indonesia-y-filipinas']]);
    expect(fin.resultado).toMatchObject({ ganador: null, motivo: 'empate' });
    expect(fin.resultado?.clasificacion).toHaveLength(4);
  });
});

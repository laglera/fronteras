import { BALANCE, type EstadoPartida, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { factorCombate, siguienteAzar } from '../src/azar';
import {
  calcularVistaPrevia,
  condicionesCombate,
  resolverCombate,
  type CondicionesCombate,
} from '../src/combate';
import { motor } from '../src/index';
import { con, conJugador, evento, hacer, idDe, reparto, terminar, tipos } from './ayudas';

const { azarMin, azarMax } = BALANCE.combate;

const condiciones = (cambios: Partial<CondicionesCombate> = {}): CondicionesCombate => ({
  enviadas: 10,
  conSuministro: true,
  tropasDefensoras: 4,
  milicia: 0,
  apoyoAliado: 0,
  defensaTerreno: 1,
  defensaFortificacion: 1,
  guarnicionNecesaria: 3,
  ...cambios,
});

describe('fórmulas', () => {
  it('multiplica ataque y defensa por sus factores', () => {
    const d = resolverCombate(
      condiciones({
        conSuministro: false,
        milicia: 2,
        apoyoAliado: 1,
        defensaTerreno: 1.3,
        defensaFortificacion: 1.2,
      }),
      1.1,
      0.9,
    );
    expect(d.ataque).toBeCloseTo(10 * 0.7 * 1.1);
    expect(d.defensa).toBeCloseTo((4 + 2 + 1) * 1.3 * 1.2 * 0.9);
  });

  it('defiende como mínimo con 1 aunque no haya nadie', () => {
    const c = condiciones({ tropasDefensoras: 0, enviadas: 1 });
    expect(resolverCombate(c, 1, 1)).toMatchObject({ defensa: 1, resultado: 'derrota' });
    expect(resolverCombate(c, 1.1, 1)).toMatchObject({
      resultado: 'victoriaSinOcupacion',
      supervivientes: 0,
      bajasDefensor: 0,
    });
  });

  it('ocupa cuando los supervivientes igualan la guarnición, y no con uno menos', () => {
    // Bajas: ceil(10 × 0,7 × 0,4) = 3.
    expect(resolverCombate(condiciones({ guarnicionNecesaria: 7 }), 1, 1)).toMatchObject({
      resultado: 'conquista',
      supervivientes: 7,
      bajasAtacante: 3,
      bajasDefensor: 4,
    });
    expect(resolverCombate(condiciones({ guarnicionNecesaria: 8 }), 1, 1)).toMatchObject({
      resultado: 'victoriaSinOcupacion',
      supervivientes: 7,
    });
  });

  it('con A = D gana la defensa', () => {
    const d = resolverCombate(condiciones({ tropasDefensoras: 10 }), 1, 1);
    // Defensor: round(10 × 0,7); atacante: ceil(10 × 0,6).
    expect(d).toMatchObject({
      resultado: 'derrota',
      bajasDefensor: 7,
      bajasAtacante: 6,
      supervivientes: 4,
    });
  });

  it('no añade bajas por el redondeo binario', () => {
    // 0,7 × 17 / 0,7 × 1,15 / 0,85 = 23 exactos.
    const c = condiciones({ enviadas: 60, tropasDefensoras: 17, conSuministro: false });
    for (let enviadas = 60; enviadas < 200; enviadas++) {
      expect(resolverCombate({ ...c, enviadas }, azarMin, azarMax).bajasAtacante).toBe(23);
    }
  });
});

describe('vista previa', () => {
  /** Recorre una rejilla fina de azar, extremos incluidos. */
  function explorar(c: CondicionesCombate, pasos: number) {
    let victorias = 0;
    let conquistas = 0;
    const supervivientes: number[] = [];
    for (let i = 0; i <= pasos; i++) {
      for (let j = 0; j <= pasos; j++) {
        const factor = (k: number) => factorCombate((k / pasos) * 0xffffffff);
        const d = resolverCombate(c, factor(i), factor(j));
        if (d.resultado === 'derrota') continue;
        victorias++;
        supervivientes.push(d.supervivientes);
        if (d.resultado === 'conquista') conquistas++;
      }
    }
    return { total: (pasos + 1) ** 2, victorias, conquistas, supervivientes };
  }
  const certeza = (n: number, total: number) =>
    n === 0 ? 'imposible' : n === total ? 'segura' : 'posible';

  it('acierta certezas, probabilidades y supervivientes en muchos casos', () => {
    for (const conSuministro of [true, false]) {
      for (const defensaTerreno of [1, 1.15, 1.3]) {
        for (let enviadas = 1; enviadas <= 16; enviadas++) {
          for (const tropasDefensoras of [0, 3, 7]) {
            for (const guarnicionNecesaria of [1, 3, 4]) {
              const c = condiciones({
                conSuministro,
                defensaTerreno,
                enviadas,
                tropasDefensoras,
                guarnicionNecesaria,
              });
              const previa = calcularVistaPrevia(c);
              const real = explorar(c, 40);
              expect(previa.victoria).toBe(certeza(real.victorias, real.total));
              expect(previa.ocupacion).toBe(certeza(real.conquistas, real.total));
              expect(
                Math.abs(previa.probabilidadVictoria - real.victorias / real.total),
              ).toBeLessThan(0.05);
              expect(
                Math.abs(previa.probabilidadOcupacion - real.conquistas / real.total),
              ).toBeLessThan(0.05);
              expect(previa.supervivientes === null).toBe(real.victorias === 0);
              for (const s of real.supervivientes) {
                expect(s).toBeGreaterThanOrEqual(previa.supervivientes!.min);
                expect(s).toBeLessThanOrEqual(previa.supervivientes!.max);
              }
            }
          }
        }
      }
    }
  });

  it('`tropasParaOcupacionSegura` es el mínimo exacto', () => {
    for (const conSuministro of [true, false]) {
      for (let tropasDefensoras = 0; tropasDefensoras <= 30; tropasDefensoras++) {
        const c = condiciones({ tropasDefensoras, conSuministro });
        const seguras = calcularVistaPrevia(c).tropasParaOcupacionSegura;
        const con = (enviadas: number) => calcularVistaPrevia({ ...c, enviadas }).ocupacion;
        for (let extra = 0; extra < 5; extra++) expect(con(seguras + extra)).toBe('segura');
        expect(con(seguras - 1)).not.toBe('segura');
      }
    }
  });

  const inicial = () =>
    con(reparto(3, [['no-a', 'no-b'], ['ne-a', 'no-d'], ['so-a']]), {
      'no-a': { tropas: 12 },
      'no-d': { tropas: 4, lealtad: 60, fortificacion: 1 },
    });
  const ataque = { origen: 'no-a', destino: 'no-d', tropas: 9 } as const;

  it('describe la situación del tablero', () => {
    const estado = inicial();
    const r = motor.vistaPreviaCombate(estado, idDe(estado, 0), ataque);
    if (!r.ok) throw new Error(r.error.mensaje);
    expect(r.previa).toMatchObject({
      enviadas: 9,
      tropasDefensoras: 4,
      milicia: 1,
      apoyoAliado: 0,
      defensaTerreno: 1,
      defensaFortificacion: 1.2,
      conSuministro: true,
      guarnicionNecesaria: 2,
    });
    // Funciona igual con la vista que con el estado.
    const vista = motor.vistaPara(estado, idDe(estado, 0));
    expect(motor.vistaPreviaCombate(vista, idDe(estado, 0), ataque)).toEqual(r);
  });

  it('el combate real cae siempre dentro de lo anunciado', () => {
    const r = motor.vistaPreviaCombate(inicial(), idDe(inicial(), 0), ataque);
    if (!r.ok) throw new Error(r.error.mensaje);
    let conquistas = 0;
    const veces = 2000;
    for (let i = 0; i < veces; i++) {
      const { eventos } = hacer(
        { ...inicial(), azar: siguienteAzar(i).valor },
        { tipo: 'atacar', ...ataque },
      );
      const { informe } = evento(eventos, 'combate')!;
      expect(informe.ataque).toBeGreaterThanOrEqual(r.previa.ataque.min - 0.05);
      expect(informe.ataque).toBeLessThanOrEqual(r.previa.ataque.max + 0.05);
      expect(informe.defensa).toBeGreaterThanOrEqual(r.previa.defensa.min - 0.05);
      expect(informe.defensa).toBeLessThanOrEqual(r.previa.defensa.max + 0.05);
      if (informe.resultado === 'conquista') conquistas++;
    }
    expect(Math.abs(conquistas / veces - r.previa.probabilidadOcupacion)).toBeLessThan(0.04);
  });

  it('rechaza lo mismo que el ataque real', () => {
    const estado = inicial();
    const r = motor.vistaPreviaCombate(estado, idDe(estado, 0), { ...ataque, tropas: 12 });
    expect(r).toMatchObject({ ok: false, error: { codigo: 'tropasInsuficientes' } });
    expect(
      motor.aplicarAccion(estado, idDe(estado, 0), { tipo: 'atacar', ...ataque, tropas: 12 }),
    ).toEqual(r);
  });
});

describe('efectos en el mapa', () => {
  const inicial = (cambios: Parameters<typeof con>[1] = {}) =>
    con(reparto(3, [['no-a', 'no-b'], ['ne-a', 'no-d'], ['so-a']]), {
      'no-a': { tropas: 25, agotadas: 2 },
      ...cambios,
    });
  const atacar = (estado: EstadoPartida, tropas: number, destino: TerritorioId = 'no-d') =>
    hacer(estado, { tipo: 'atacar', origen: 'no-a', destino, tropas });

  it('la conquista ocupa con los supervivientes agotados y daña el territorio', () => {
    const { estado, eventos } = atacar(
      inicial({ 'no-d': { tropas: 2, poblacion: 11, lealtad: 90, fortificacion: 2 } }),
      20,
    );
    const { informe } = evento(eventos, 'combate')!;
    expect(informe).toMatchObject({ resultado: 'conquista', bajasDefensor: 2, enviadas: 20 });
    expect(informe.supervivientes).toBe(20 - informe.bajasAtacante);
    expect(estado.territorios['no-d']).toMatchObject({
      dueno: idDe(estado, 0),
      tropas: informe.supervivientes,
      agotadas: informe.supervivientes,
      lealtad: 40,
      poblacion: 9,
      fortificacion: 1,
    });
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 5, agotadas: 2 });
  });

  it('la población no baja de 1 ni la fortificación de 0', () => {
    const { estado } = atacar(inicial({ 'no-d': { tropas: 0, poblacion: 1 } }), 10);
    expect(estado.territorios['no-d']).toMatchObject({ poblacion: 1, fortificacion: 0 });
  });

  it('sin guarnición suficiente, el defensor sigue con 0 tropas y 20 menos de lealtad', () => {
    // Contra 0 tropas y 1 de milicia, 3 atacantes ganan siempre y nunca quedan 4.
    const { estado, eventos } = atacar(
      inicial({ 'no-d': { tropas: 0, poblacion: 14, lealtad: 15, fortificacion: 1 } }),
      3,
    );
    const { informe } = evento(eventos, 'combate')!;
    expect(informe).toMatchObject({ resultado: 'victoriaSinOcupacion', guarnicionNecesaria: 4 });
    expect(estado.territorios['no-d']).toMatchObject({
      dueno: idDe(estado, 1),
      tropas: 0,
      lealtad: 0,
      poblacion: 14,
      fortificacion: 1,
    });
    expect(estado.territorios['no-a']).toMatchObject({
      tropas: 25 - informe.bajasAtacante,
      agotadas: 2 + informe.supervivientes,
    });
  });

  it('la derrota resta tropas a los dos y las agotadas nunca superan al total', () => {
    const { estado, eventos } = atacar(
      inicial({ 'no-d': { tropas: 20, agotadas: 20, lealtad: 80 } }),
      10,
    );
    const { informe } = evento(eventos, 'combate')!;
    expect(informe).toMatchObject({ resultado: 'derrota', bajasAtacante: 6, supervivientes: 4 });
    expect(informe.bajasDefensor).toBeGreaterThan(0);
    const quedan = 20 - informe.bajasDefensor;
    expect(estado.territorios['no-d']).toMatchObject({
      dueno: idDe(estado, 1),
      tropas: quedan,
      agotadas: quedan,
      lealtad: 80,
    });
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 19, agotadas: 6 });
  });

  it('un neutral vencido sin ocupar sigue siendo neutral', () => {
    const { estado, eventos } = atacar(
      con(reparto(3, [['no-a'], ['ne-a'], ['so-a']]), {
        'no-b': { tropas: 0, poblacion: 12, lealtad: 60 },
      }),
      3,
      'no-b',
    );
    expect(evento(eventos, 'combate')!.informe).toMatchObject({
      defensor: null,
      resultado: 'victoriaSinOcupacion',
    });
    expect(estado.territorios['no-b']).toMatchObject({ dueno: null, tropas: 0, lealtad: 40 });
  });
});

describe('capital y suministro', () => {
  const inicial = () =>
    conJugador(
      con(reparto(3, [['no-a', 'no-b'], ['no-d', 'no-e', 'ne-a'], ['so-a']]), {
        'no-a': { tropas: 30 },
        'no-d': { tropas: 1 },
      }),
      1,
      { oro: 30 },
    );
  const conSuministro = (estado: EstadoPartida, id: TerritorioId) =>
    motor.vistaPara(estado, 'j1').territorios[id].conSuministro;

  it('solo hay suministro con un camino propio hasta la capital', () => {
    const estado = inicial();
    expect(conSuministro(estado, 'no-d')).toBe(true);
    expect(conSuministro(estado, 'no-e')).toBe(true);
    expect(conSuministro(estado, 'ne-a')).toBe(false);
    expect(conSuministro(estado, 'no-c')).toBe(false);
    const c = condicionesCombate(estado, idDe(estado, 1), {
      origen: 'ne-a',
      destino: 'ne-b',
      tropas: 1,
    });
    expect(c.conSuministro).toBe(false);
  });

  it('perder la capital deja sin suministro hasta el siguiente turno', () => {
    const { estado, eventos } = hacer(inicial(), {
      tipo: 'atacar',
      origen: 'no-a',
      destino: 'no-d',
      tropas: 25,
    });
    expect(tipos(eventos)).toEqual(['combate', 'capitalPerdida']);
    expect(estado.jugadores[1]).toMatchObject({ capital: null, eliminado: false });
    expect(conSuministro(estado, 'no-e')).toBe(false);

    const suTurno = terminar(estado);
    expect(evento(suTurno.eventos, 'capitalTrasladada')?.territorio).toBe('ne-a');
    expect(conSuministro(suTurno.estado, 'ne-a')).toBe(true);
    expect(conSuministro(suTurno.estado, 'no-e')).toBe(false);
  });
});

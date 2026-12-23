import {
  VECINOS,
  esquemaAccion,
  type Accion,
  type EstadoPartida,
  type TerritorioId,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { azarDeTexto } from '../src/azar';
import { motor } from '../src/index';
import { codigo, con, conJugador, evento, hacer, idDe, nueva, reparto, terminar, tipos } from './ayudas';

/** Todos los territorios tienen 5 tropas. Población: no-a 3, no-b 2, no-d 2, so-f 3. */
const base = () =>
  conJugador(reparto(4, [['no-a', 'no-b', 'so-f'], ['ne-a'], ['so-a']]), 0, { porColocar: 6 });

const colocar = (territorio: TerritorioId, tropas: number): Accion => ({
  tipo: 'colocar',
  territorio,
  tropas,
});
const mover = (origen: TerritorioId, destino: TerritorioId, tropas: number): Accion => ({
  tipo: 'mover',
  origen,
  destino,
  tropas,
});
const atacar = (origen: TerritorioId, destino: TerritorioId, tropas: number): Accion => ({
  tipo: 'atacar',
  origen,
  destino,
  tropas,
});

function mensaje(estado: EstadoPartida, accion: Accion) {
  const r = motor.aplicarAccion(estado, estado.turno.jugadorId, accion);
  return r.ok ? null : r.error.mensaje;
}

describe('colocar', () => {
  it('gasta las tropas recibidas, en uno o varios territorios, y pueden actuar', () => {
    const { estado, eventos } = hacer(base(), colocar('no-a', 4));
    expect(estado.jugadores[0]!.porColocar).toBe(2);
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 9, agotadas: 0 });
    expect(eventos).toEqual([
      {
        tipo: 'colocacion',
        jugadorId: idDe(estado, 0),
        territorio: 'no-a',
        tropas: 4,
        automatica: false,
      },
    ]);
    expect(codigo(estado, mover('no-a', 'no-b', 6))).toBeNull();
    expect(codigo(estado, colocar('so-f', 2))).toBeNull();
  });

  it('no deja colocar más de las que quedan ni en territorio ajeno', () => {
    expect(mensaje(base(), colocar('no-a', 7))).toBe('Solo te quedan 6 tropas por colocar.');
    const una = conJugador(base(), 0, { porColocar: 1 });
    expect(mensaje(una, colocar('no-a', 2))).toBe('Solo te queda 1 tropa por colocar.');
    const nada = conJugador(base(), 0, { porColocar: 0 });
    expect(codigo(nada, colocar('no-a', 1))).toBe('sinTropasPorColocar');
    expect(codigo(base(), colocar('ne-a', 1))).toBe('territorioAjeno');
  });

  it('al terminar el turno, las que quedan van de una en una a lo peor defendido de la frontera', () => {
    // no-a queda en el interior; no-b, no-d y so-f tocan a otros.
    const estado = con(
      conJugador(reparto(4, [['no-a', 'no-b', 'no-d', 'so-f'], ['ne-a'], ['so-a']]), 0, {
        porColocar: 6,
      }),
      { 'no-a': { tropas: 3 }, 'no-b': { tropas: 3 }, 'no-d': { tropas: 4 }, 'so-f': { tropas: 9 } },
    );
    const { estado: fin, eventos } = terminar(estado);
    expect(fin.jugadores[0]!.porColocar).toBe(0);
    expect(fin.territorios['no-a'].tropas).toBe(3);
    expect(fin.territorios['no-b'].tropas).toBe(7);
    expect(fin.territorios['no-d'].tropas).toBe(6);
    expect(fin.territorios['so-f'].tropas).toBe(9);
    expect(tipos(eventos)).toEqual(['colocacion', 'colocacion', 'turnoTerminado', 'turnoIniciado']);
    expect(evento(eventos, 'colocacion')).toMatchObject({ automatica: true });
  });
});

describe('mover', () => {
  it('agota las tropas que se mueven y no las demás', () => {
    const inicial = con(base(), { 'no-a': { agotadas: 1 }, 'no-b': { agotadas: 2 } });
    const { estado } = hacer(inicial, mover('no-a', 'no-b', 2));
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 3, agotadas: 1 });
    expect(estado.territorios['no-b']).toMatchObject({ tropas: 7, agotadas: 4 });
  });

  it('deja tantas tropas como población y no usa las agotadas', () => {
    expect(codigo(base(), mover('no-a', 'no-b', 2))).toBeNull();
    expect(mensaje(base(), mover('no-a', 'no-b', 3))).toBe(
      'Desde Canadá Oeste puedes enviar como máximo 2 tropas. Allí deben quedarse siempre 3, tantas como su población.',
    );
    const cansado = con(base(), { 'no-a': { tropas: 9, agotadas: 7 } });
    expect(codigo(cansado, mover('no-a', 'no-b', 2))).toBeNull();
    expect(mensaje(cansado, mover('no-a', 'no-b', 3))).toContain('descansan');
    const justo = con(base(), { 'no-a': { tropas: 3 } });
    expect(mensaje(justo, mover('no-a', 'no-b', 1))).toContain('no hay tropas libres');
  });

  it('solo entre territorios propios y vecinos', () => {
    expect(codigo(base(), mover('no-a', 'so-f', 1))).toBe('noSonVecinos');
    expect(codigo(base(), mover('no-a', 'no-a', 1))).toBe('noSonVecinos');
    expect(codigo(base(), mover('no-a', 'no-d', 1))).toBe('territorioAjeno');
    expect(codigo(base(), mover('ne-a', 'ne-b', 1))).toBe('territorioAjeno');
  });

  it.each([0, -1, 1.5, Number.NaN])('rechaza la cantidad %d', (tropas) => {
    expect(codigo(base(), mover('no-a', 'no-b', tropas))).toBe('cantidadInvalida');
  });
});

describe('atacar', () => {
  // no-d tiene 5 tropas y población 2: cuesta 7.
  const fuerte = (tropas = 12) => con(base(), { 'no-a': { tropas } });

  it('cuesta las tropas que defienden más la población', () => {
    expect(motor.coste(base(), 'no-d')).toBe(7);
    expect(motor.coste(con(base(), { 'no-d': { tropas: 2 } }), 'no-d')).toBe(4);
    expect(mensaje(fuerte(), atacar('no-a', 'no-d', 6))).toBe(
      'Conquistar EE. UU. Oeste cuesta 7 tropas.',
    );
  });

  it('caen tantas como defendían y las demás ocupan y descansan', () => {
    const { estado, eventos } = hacer(fuerte(), atacar('no-a', 'no-d', 8));
    const yo = idDe(estado, 0);
    expect(estado.territorios['no-d']).toEqual({ id: 'no-d', dueno: yo, tropas: 3, agotadas: 3 });
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 4, agotadas: 0 });
    expect(eventos).toEqual([
      {
        tipo: 'conquista',
        jugadorId: yo,
        defensor: null,
        origen: 'no-a',
        destino: 'no-d',
        enviadas: 8,
        bajas: 5,
      },
    ]);
  });

  it('nunca depende del azar', () => {
    const resultados = [1, 2, 3].map(
      (semilla) => hacer({ ...fuerte(), semilla }, atacar('no-a', 'no-d', 7)).estado.territorios,
    );
    expect(new Set(resultados.map((t) => JSON.stringify(t))).size).toBe(1);
  });

  it('exige un vecino ajeno y tropas libres', () => {
    expect(codigo(base(), atacar('no-a', 'no-b', 1))).toBe('territorioPropio');
    expect(codigo(base(), atacar('no-a', 'ne-a', 9))).toBe('noSonVecinos');
    expect(mensaje(fuerte(9), atacar('no-a', 'no-d', 7))).toContain('como máximo 6 tropas');
    expect(codigo(fuerte(10), atacar('no-a', 'no-d', 7))).toBeNull();
  });
});

describe('turno y permisos', () => {
  it('solo actúa quien tiene el turno, mientras la partida sigue', () => {
    const estado = base();
    const error = (e: EstadoPartida, id: string) => {
      const r = motor.aplicarAccion(e, id, { tipo: 'terminarTurno' });
      return r.ok ? null : r.error.codigo;
    };
    expect(error(estado, idDe(estado, 1))).toBe('noEsTuTurno');
    expect(error(estado, 'j9')).toBe('jugadorDesconocido');
    const sinUno = conJugador(estado, 1, { eliminado: true });
    expect(error(sinUno, idDe(estado, 1))).toBe('jugadorEliminado');
    expect(error({ ...estado, fase: 'terminada' }, idDe(estado, 0))).toBe('partidaTerminada');
  });
});

describe('pureza', () => {
  it('no modifica el estado recibido', () => {
    const estado = con(base(), { 'no-a': { tropas: 12 } });
    const copia = structuredClone(estado);
    const acciones: Accion[] = [
      colocar('no-a', 2),
      mover('no-a', 'no-b', 2),
      atacar('no-a', 'no-d', 7),
      { tipo: 'terminarTurno' },
    ];
    for (const accion of acciones) hacer(estado, accion);
    motor.vistaPara(estado, idDe(estado, 0));
    motor.opcionesTerritorio(estado, idDe(estado, 0), 'no-a');
    expect(estado).toEqual(copia);
  });
});

describe('opciones de un territorio', () => {
  /** Las opciones deben ofrecer exactamente lo que `aplicarAccion` acepta. */
  function comprobar(estado: EstadoPartida, territorio: TerritorioId) {
    const yo = estado.turno.jugadorId;
    const o = motor.opcionesTerritorio(estado, yo, territorio);
    const valida = (a: Accion) => motor.aplicarAccion(estado, yo, a).ok;

    const comprobarMaximo = (maximo: number, crear: (n: number) => Accion) => {
      if (maximo > 0) expect(valida(crear(maximo))).toBe(true);
      expect(valida(crear(maximo + 1))).toBe(false);
    };
    comprobarMaximo(o.colocar.maximo, (n) => colocar(territorio, n));
    expect(o.colocar.maximo > 0).toBe(o.colocar.motivo === null);
    for (const vecino of VECINOS[territorio]) {
      const puedeMover = o.mover.destinos.includes(vecino);
      expect(valida(mover(territorio, vecino, 1))).toBe(puedeMover);
      if (puedeMover) comprobarMaximo(o.mover.maximo, (n) => mover(territorio, vecino, n));

      const objetivo = o.atacar.destinos.find((d) => d.territorio === vecino);
      if (!objetivo) continue;
      expect(objetivo.coste).toBe(motor.coste(estado, vecino));
      expect(valida(atacar(territorio, vecino, objetivo.coste))).toBe(objetivo.motivo === null);
      expect(valida(atacar(territorio, vecino, objetivo.coste - 1))).toBe(false);
      if (objetivo.motivo === null) {
        expect(o.atacar.motivo).toBeNull();
        comprobarMaximo(o.atacar.maximo, (n) => atacar(territorio, vecino, n));
      }
    }
  }

  it('coinciden con la validación en partidas al azar', () => {
    let tirada = 0;
    const elegir = <T>(lista: readonly T[]): T =>
      lista[Math.floor(azarDeTexto(`prueba ${tirada++}`) * lista.length)]!;
    for (const cuantos of [2, 4]) {
      let estado = nueva(cuantos, cuantos);
      for (let paso = 0; paso < 400 && estado.fase === 'enCurso'; paso++) {
        const yo = estado.turno.jugadorId;
        const ids = Object.keys(estado.territorios) as TerritorioId[];
        comprobar(estado, elegir(ids));
        const posibles: Accion[] = [{ tipo: 'terminarTurno' }];
        for (const id of ids) {
          const o = motor.opcionesTerritorio(estado, yo, id);
          if (o.colocar.maximo > 0) posibles.push(colocar(id, o.colocar.maximo));
          for (const d of o.mover.destinos) posibles.push(mover(id, d, o.mover.maximo));
          for (const { territorio, motivo } of o.atacar.destinos) {
            if (!motivo) posibles.push(atacar(id, territorio, o.atacar.maximo));
          }
        }
        estado = hacer(estado, esquemaAccion.parse(elegir(posibles))).estado;
      }
    }
  });

  it('explica cada motivo', () => {
    const estado = base();
    const yo = idDe(estado, 0);
    const ajeno = motor.opcionesTerritorio(estado, yo, 'ne-a');
    expect(ajeno.mover.motivo?.codigo).toBe('territorioAjeno');
    expect(ajeno.atacar.destinos).toEqual([]);
    const aislado = motor.opcionesTerritorio(estado, yo, 'so-f');
    expect(aislado.mover.motivo?.codigo).toBe('noSonVecinos');
    expect(motor.opcionesTerritorio(estado, yo, 'no-a').atacar).toMatchObject({
      maximo: 2,
      motivo: null,
      destinos: [{ territorio: 'no-d', coste: 7, motivo: { codigo: 'tropasInsuficientes' } }],
    });
    const cansado = con(estado, { 'no-a': { agotadas: 5 } });
    expect(motor.opcionesTerritorio(cansado, yo, 'no-a').atacar).toMatchObject({
      maximo: 0,
      motivo: { codigo: 'tropasInsuficientes' },
    });
    const otro = motor.opcionesTerritorio(estado, idDe(estado, 1), 'ne-a');
    expect(otro.atacar.motivo?.codigo).toBe('noEsTuTurno');
  });
});

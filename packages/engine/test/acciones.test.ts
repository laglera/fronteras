import {
  VECINOS,
  esquemaAccion,
  type Accion,
  type EstadoPartida,
  type TerritorioId,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { siguienteAzar } from '../src/azar';
import { motor } from '../src/index';
import { codigo, con, conJugador, hacer, idDe, nueva, reparto, tipos } from './ayudas';

const base = () =>
  conJugador(reparto(3, [['no-a', 'no-b', 'so-f'], ['ne-a'], ['so-a']]), 0, { oro: 40 });

const reclutar = (territorio: TerritorioId, tropas: number): Accion => ({
  tipo: 'reclutar',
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

describe('reclutar', () => {
  it('cobra oro y población, y las tropas nuevas pueden actuar', () => {
    const { estado, eventos } = hacer(base(), reclutar('no-a', 4));
    expect(estado.jugadores[0]!.oro).toBe(32);
    expect(estado.territorios['no-a']).toMatchObject({
      tropas: 9,
      agotadas: 0,
      poblacion: 10,
      reclutadasEsteTurno: 4,
    });
    expect(tipos(eventos)).toEqual(['reclutamiento']);
    expect(codigo(estado, mover('no-a', 'no-b', 8))).toBeNull();
  });

  it('respeta el máximo por territorio y turno, también en varias compras', () => {
    expect(codigo(base(), reclutar('no-a', 6))).toBeNull();
    expect(codigo(base(), reclutar('no-a', 7))).toBe('limiteReclutamiento');
    const { estado } = hacer(base(), reclutar('no-a', 3));
    // Quedan 11 de población: 5 de máximo, y ya van 3.
    expect(codigo(estado, reclutar('no-a', 2))).toBeNull();
    expect(codigo(estado, reclutar('no-a', 3))).toBe('limiteReclutamiento');
  });

  it('exige oro, suministro, población y un territorio propio', () => {
    const pobre = conJugador(base(), 0, { oro: 4 });
    expect(motor.aplicarAccion(pobre, idDe(pobre, 0), reclutar('no-a', 3))).toEqual({
      ok: false,
      error: { codigo: 'oroInsuficiente', mensaje: 'Necesitas 6 de oro y tienes 4.' },
    });
    expect(codigo(base(), reclutar('so-f', 1))).toBe('sinSuministro');
    expect(codigo(base(), reclutar('ne-a', 1))).toBe('territorioAjeno');
    const vacio = con(base(), { 'no-b': { poblacion: 1 } });
    expect(codigo(vacio, reclutar('no-b', 1))).toBe('poblacionInsuficiente');
  });

  it('siempre deja al menos 1 de población', () => {
    const { estado } = hacer(con(base(), { 'no-b': { poblacion: 2 } }), reclutar('no-b', 1));
    expect(estado.territorios['no-b'].poblacion).toBe(1);
  });

  it('no se puede sin capital', () => {
    const estado = conJugador(base(), 0, { capital: null });
    expect(codigo(estado, reclutar('no-a', 1))).toBe('sinSuministro');
  });
});

describe('fortificar', () => {
  it('sube un nivel por 6 de oro, hasta 2', () => {
    const accion = { tipo: 'fortificar', territorio: 'so-f' } as const;
    const uno = hacer(conJugador(base(), 0, { oro: 13 }), accion);
    const dos = hacer(uno.estado, accion);
    expect(dos.estado.territorios['so-f'].fortificacion).toBe(2);
    expect(dos.estado.jugadores[0]!.oro).toBe(1);
    expect(dos.eventos).toMatchObject([{ tipo: 'fortificacion', nivel: 2 }]);
    expect(codigo(dos.estado, accion)).toBe('fortificacionMaxima');
    expect(codigo(uno.estado, { ...accion, territorio: 'ne-a' })).toBe('territorioAjeno');
    expect(codigo(conJugador(base(), 0, { oro: 5 }), accion)).toBe('oroInsuficiente');
  });
});

describe('mover', () => {
  it('agota las tropas que se mueven y no las demás', () => {
    const inicial = con(base(), { 'no-a': { agotadas: 1 }, 'no-b': { agotadas: 2 } });
    const { estado } = hacer(inicial, mover('no-a', 'no-b', 3));
    expect(estado.territorios['no-a']).toMatchObject({ tropas: 2, agotadas: 1 });
    expect(estado.territorios['no-b']).toMatchObject({ tropas: 8, agotadas: 5 });
  });

  it('deja al menos 1 tropa y no usa las agotadas', () => {
    expect(codigo(base(), mover('no-a', 'no-b', 4))).toBeNull();
    expect(codigo(base(), mover('no-a', 'no-b', 5))).toBe('tropasInsuficientes');
    const cansado = con(base(), { 'no-a': { agotadas: 3 } });
    expect(codigo(cansado, mover('no-a', 'no-b', 2))).toBeNull();
    expect(codigo(cansado, mover('no-a', 'no-b', 3))).toBe('tropasInsuficientes');
    const vacio = con(base(), { 'no-a': { tropas: 0 } });
    expect(codigo(vacio, mover('no-a', 'no-b', 1))).toBe('tropasInsuficientes');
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

describe('turno y permisos', () => {
  const accion = { tipo: 'terminarTurno' } as const;

  it('solo actúa quien tiene el turno, mientras la partida sigue', () => {
    const estado = base();
    const error = (e: EstadoPartida, id: string) => {
      const r = motor.aplicarAccion(e, id, accion);
      return r.ok ? null : r.error.codigo;
    };
    expect(error(estado, idDe(estado, 1))).toBe('noEsTuTurno');
    expect(error(estado, 'j4')).toBe('jugadorDesconocido');
    const sinUno = conJugador(estado, 1, { eliminado: true });
    expect(error(sinUno, idDe(estado, 1))).toBe('jugadorEliminado');
    expect(error({ ...estado, fase: 'terminada' }, idDe(estado, 0))).toBe('partidaTerminada');
  });

  it('atacar exige un vecino ajeno', () => {
    expect(codigo(base(), atacar('no-a', 'no-b', 1))).toBe('territorioPropio');
    expect(codigo(base(), atacar('no-a', 'ne-a', 1))).toBe('noSonVecinos');
    expect(codigo(base(), atacar('no-a', 'no-d', 5))).toBe('tropasInsuficientes');
  });
});

describe('pureza', () => {
  it('no modifica el estado recibido', () => {
    const estado = base();
    const copia = structuredClone(estado);
    const acciones: Accion[] = [
      reclutar('no-a', 2),
      { tipo: 'fortificar', territorio: 'no-a' },
      mover('no-a', 'no-b', 2),
      atacar('no-a', 'no-d', 4),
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
    comprobarMaximo(o.reclutar.maximo, (n) => reclutar(territorio, n));
    expect(o.reclutar.maximo > 0).toBe(o.reclutar.motivo === null);
    expect(valida({ tipo: 'fortificar', territorio })).toBe(o.fortificar.motivo === null);
    for (const vecino of VECINOS[territorio]) {
      const puedeMover = o.mover.destinos.includes(vecino);
      expect(valida(mover(territorio, vecino, 1))).toBe(puedeMover);
      if (puedeMover) comprobarMaximo(o.mover.maximo, (n) => mover(territorio, vecino, n));

      const objetivo = o.atacar.destinos.find((d) => d.territorio === vecino);
      const puedeAtacar = objetivo !== undefined && objetivo.motivo === null;
      expect(valida(atacar(territorio, vecino, 1))).toBe(puedeAtacar);
      if (puedeAtacar) {
        expect(o.atacar.motivo).toBeNull();
        comprobarMaximo(o.atacar.maximo, (n) => atacar(territorio, vecino, n));
      }
    }
  }

  it('coinciden con la validación en partidas al azar', () => {
    let azar = 99;
    const elegir = <T>(lista: readonly T[]): T => {
      const tirada = siguienteAzar(azar);
      azar = tirada.azar;
      return lista[tirada.valor % lista.length]!;
    };
    for (const cuantos of [2, 3, 4]) {
      let estado = nueva(cuantos, cuantos);
      for (let paso = 0; paso < 400 && estado.fase === 'enCurso'; paso++) {
        const yo = estado.turno.jugadorId;
        const ids = Object.keys(estado.territorios) as TerritorioId[];
        comprobar(estado, elegir(ids));
        const posibles: Accion[] = [{ tipo: 'terminarTurno' }];
        for (const id of ids) {
          const o = motor.opcionesTerritorio(estado, yo, id);
          if (o.reclutar.maximo > 0) posibles.push(reclutar(id, o.reclutar.maximo));
          if (!o.fortificar.motivo) posibles.push({ tipo: 'fortificar', territorio: id });
          for (const d of o.mover.destinos) posibles.push(mover(id, d, o.mover.maximo));
          for (const { territorio, motivo } of o.atacar.destinos) {
            if (!motivo) posibles.push(atacar(id, territorio, o.atacar.maximo));
          }
        }
        const accion = esquemaAccion.parse(elegir(posibles));
        estado = hacer(estado, accion).estado;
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
    expect(aislado.reclutar.motivo?.codigo).toBe('sinSuministro');
    expect(aislado.mover.motivo?.codigo).toBe('noSonVecinos');
    const cansado = con(estado, { 'no-a': { agotadas: 5 } });
    const { atacar: ataque } = motor.opcionesTerritorio(cansado, yo, 'no-a');
    expect(ataque).toMatchObject({ maximo: 0, motivo: { codigo: 'tropasInsuficientes' } });
    expect(ataque.destinos).toMatchObject([
      { territorio: 'no-d', motivo: { codigo: 'tropasInsuficientes' } },
    ]);
    const otro = motor.opcionesTerritorio(estado, idDe(estado, 1), 'ne-a');
    expect(otro.atacar.motivo?.codigo).toBe('noEsTuTurno');
  });
});

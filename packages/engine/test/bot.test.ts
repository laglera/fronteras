import { CONEXIONES, sonVecinos, type Accion } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import {
  con,
  conJugador,
  hacer,
  idDe,
  nueva,
  reflejar,
  reflejarEstado,
  reparto,
} from './ayudas';

const decidir = (estado: ReturnType<typeof nueva>) =>
  motor.elegirAccionBot(motor.vistaPara(estado, estado.turno.jugadorId));

describe('bot', () => {
  it('juega partidas completas con acciones válidas y sin eternizarse', () => {
    for (const cuantos of [2, 4]) {
      for (let semilla = 0; semilla < 15; semilla++) {
        let estado = nueva(cuantos, semilla);
        let pasos = 0;
        while (estado.fase === 'enCurso') {
          estado = hacer(estado, decidir(estado)).estado;
          expect(++pasos).toBeLessThan(2000);
        }
        expect(estado.resultado).not.toBeNull();
      }
    }
  });

  it('decide siempre lo mismo ante la misma vista', () => {
    const vista = motor.vistaPara(nueva(4), nueva(4).turno.jugadorId);
    expect(motor.elegirAccionBot(vista)).toEqual(motor.elegirAccionBot(structuredClone(vista)));
  });

  it('juega igual desde cualquier cuadrante', () => {
    const reflejarAccion = (accion: Accion, reflejo: number): Accion => {
      switch (accion.tipo) {
        case 'mover':
        case 'atacar':
          return {
            ...accion,
            origen: reflejar(accion.origen, reflejo),
            destino: reflejar(accion.destino, reflejo),
          };
        case 'reclutar':
        case 'fortificar':
          return { ...accion, territorio: reflejar(accion.territorio, reflejo) };
        case 'terminarTurno':
          return accion;
      }
    };
    for (const reflejo of [1, 2, 3]) {
      // La prueba solo tiene sentido porque el mapa es simétrico.
      for (const [a, b] of CONEXIONES) {
        expect(sonVecinos(reflejar(a, reflejo), reflejar(b, reflejo))).toBe(true);
      }
      for (const cuantos of [2, 4]) {
        let estado = nueva(cuantos, 11);
        while (estado.fase === 'enCurso') {
          const accion = decidir(estado);
          // Quien ha perdido la capital en este turno no tiene un sitio de referencia.
          const { capital } = estado.jugadores.find((j) => j.id === estado.turno.jugadorId)!;
          if (capital) {
            expect(decidir(reflejarEstado(estado, reflejo))).toEqual(
              reflejarAccion(accion, reflejo),
            );
          }
          estado = hacer(estado, accion).estado;
        }
      }
    }
  });

  const sinOro = () =>
    conJugador(reparto(4, [['no-a', 'no-b'], ['ne-a'], ['so-a']]), 0, { oro: 0 });

  it('ocupa un neutral débil sin dejar su territorio por debajo de la guarnición', () => {
    const estado = con(sinOro(), { 'no-a': { tropas: 14 }, 'no-d': { tropas: 2 } });
    const accion = decidir(estado);
    expect(accion).toMatchObject({ tipo: 'atacar', origen: 'no-a', destino: 'no-d' });
    expect(hacer(estado, accion).estado.territorios['no-a'].tropas).toBeGreaterThanOrEqual(3);
  });

  it('cubre primero las guarniciones', () => {
    const estado = conJugador(con(sinOro(), { 'no-b': { tropas: 0 } }), 0, { oro: 20 });
    expect(decidir(estado)).toEqual({ tipo: 'reclutar', territorio: 'no-b', tropas: 2 });
    const pobre = conJugador(estado, 0, { oro: 0 });
    expect(decidir(pobre)).toEqual({ tipo: 'mover', origen: 'no-a', destino: 'no-b', tropas: 2 });
  });

  it('termina el turno si no hay nada útil que hacer', () => {
    expect(decidir(sinOro())).toEqual({ tipo: 'terminarTurno' });
  });

  it('fuera de su turno solo propone terminar', () => {
    const estado = nueva(4);
    const vista = motor.vistaPara(estado, idDe(estado, 1));
    expect(motor.elegirAccionBot(vista)).toEqual({ tipo: 'terminarTurno' });
  });
});

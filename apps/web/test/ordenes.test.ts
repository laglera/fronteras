import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS, VECINOS, type EstadoPartida, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import {
  conquistables,
  motivoSinAtaque,
  motivoSinReclutar,
  opcionesPropias,
  planesContra,
  planesDesde,
  reclutables,
} from '../src/partida/ordenes';

/** Mi turno en una partida de muestra, con los cambios que se pidan. */
function situacion(cambiar: (p: EstadoPartida) => void = () => {}) {
  const partida = structuredClone(ESCENARIOS.miTurno.partida);
  cambiar(partida);
  const vista = motor.vistaPara(partida, 'j1');
  const opciones = opcionesPropias(motor, vista);
  return { partida, vista, opciones };
}
const mios = (p: EstadoPartida) => Object.values(p.territorios).filter((t) => t.dueno === 'j1');
const contra = (id: TerritorioId, cambiar?: (p: EstadoPartida) => void) => {
  const { vista, opciones } = situacion(cambiar);
  return planesContra(motor, vista, opciones, id);
};

describe('planes de ataque', () => {
  it('pone primero el origen que conquista sin gastar', () => {
    expect(contra('no-f').map((p) => [p.origen, p.alcance])).toEqual([
      ['no-c', 'ya'],
      ['no-e', 'no'],
    ]);
  });

  it('solo cuenta con reclutar lo que cabe y se puede pagar', () => {
    expect(contra('so-d')[0]).toMatchObject({ alcance: 'reclutando', reclutar: 3, tropas: 6 });
    expect(contra('so-d', (p) => (p.jugadores[0]!.oro = 4))[0]).toMatchObject({
      alcance: 'no',
      reclutar: 2,
    });
  });

  it('un origen agotado sirve si se recluta en él: las tropas nuevas pueden atacar', () => {
    const [plan] = contra('so-d', (p) => {
      p.territorios['no-d'].agotadas = p.territorios['no-d'].tropas;
      p.territorios['no-d'].poblacion = 40;
      p.jugadores[0]!.oro = 100;
    });
    expect(plan).toMatchObject({ alcance: 'reclutando', libres: 0, reclutar: 6, previa: null });
  });

  it('lo que promete como seguro se cumple con las reglas del juego', () => {
    const cambios: ((p: EstadoPartida) => void)[] = [0, 4, 14, 60].flatMap((oro) =>
      [0, 1, 3].map((agotadas) => (p: EstadoPartida) => {
        p.jugadores[0]!.oro = oro;
        for (const t of mios(p)) {
          t.agotadas = Math.min(agotadas, t.tropas);
          t.poblacion = 20;
        }
      }),
    );
    let comprobados = 0;
    for (const cambiar of cambios) {
      const { partida, vista, opciones } = situacion(cambiar);
      const seguros = conquistables(motor, vista, opciones);
      for (const destino of TERRITORIO_IDS) {
        const [plan] = planesContra(motor, vista, opciones, destino);
        expect(seguros.has(destino)).toBe(plan?.alcance === 'ya' || plan?.alcance === 'reclutando');
        if (!plan || !seguros.has(destino)) continue;
        // Con varias semillas: la suerte no puede estropearlo.
        for (let semilla = 1; semilla <= 5; semilla++) {
          let estado: EstadoPartida = { ...structuredClone(partida), azar: semilla * 104_729 };
          for (const accion of [
            ...(plan.reclutar
              ? [{ tipo: 'reclutar', territorio: plan.origen, tropas: plan.reclutar } as const]
              : []),
            { tipo: 'atacar', origen: plan.origen, destino, tropas: plan.tropas } as const,
          ]) {
            const r = motor.aplicarAccion(estado, 'j1', accion);
            if (!r.ok) throw new Error(`${destino}: ${r.error.mensaje}`);
            estado = r.estado;
          }
          expect(estado.territorios[destino].dueno).toBe('j1');
          comprobados++;
        }
      }
    }
    expect(comprobados).toBeGreaterThan(100);
  });

  it('desde un territorio salen los mismos planes que contra cada vecino', () => {
    const { vista, opciones } = situacion();
    for (const origen of opciones.keys())
      for (const plan of planesDesde(motor, vista, opciones, origen))
        expect(planesContra(motor, vista, opciones, plan.destino)).toContainEqual(plan);
  });
});

describe('por qué no se puede atacar', () => {
  const motivo = (id: TerritorioId, cambiar?: (p: EstadoPartida) => void) => {
    const { vista, opciones } = situacion(cambiar);
    expect(planesContra(motor, vista, opciones, id)).toEqual([]);
    return motivoSinAtaque(vista, opciones, id);
  };

  it('distingue lo que está lejos, lo de un socio y la falta de tropas', () => {
    expect(motivo('se-a')).toBe('No tienes ningún territorio conectado con él.');
    expect(
      motivo('ne-c', (p) => {
        p.pactos = [
          { id: 'p1', tipo: 'alianza', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
        ];
      }),
    ).toBe('Tienes un pacto con Leo.');
    expect(
      motivo('ne-c', (p) => {
        p.jugadores[0]!.oro = 0;
        p.territorios['no-c'].tropas = 1;
      }),
    ).toBe('Países Nórdicos está al lado, pero sin tropas libres para atacarla.');
  });

  it('siempre que no hay plan da un motivo, y ningún plan es contra un socio', () => {
    const { vista, opciones } = situacion((p) => {
      p.pactos = [
        { id: 'p1', tipo: 'alianza', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
      ];
    });
    for (const id of TERRITORIO_IDS.filter((t) => !opciones.has(t))) {
      const planes = planesContra(motor, vista, opciones, id);
      if (vista.territorios[id].dueno === 'j2') expect(planes).toEqual([]);
      if (!VECINOS[id].some((v) => opciones.has(v))) expect(planes).toEqual([]);
      if (!planes.length) expect(motivoSinAtaque(vista, opciones, id)).toMatch(/\.$/);
    }
  });
});

describe('reclutar', () => {
  it('cuenta lo que limita antes: el oro o lo que cabe', () => {
    const cuantas = (oro: number) => {
      const { vista, opciones } = situacion((p) => (p.jugadores[0]!.oro = oro));
      return reclutables(vista, opciones);
    };
    expect(cuantas(1)).toBe(0);
    expect(cuantas(14)).toBe(7);
    expect(cuantas(500)).toBe(19);
  });

  it('distingue falta de oro, tope del turno y falta de camino a la capital', () => {
    const motivo = (cambiar: (p: EstadoPartida) => void) =>
      motivoSinReclutar(situacion(cambiar).opciones, 'no-b');
    expect(motivo(() => {})).toBeNull();
    expect(motivo((p) => (p.jugadores[0]!.oro = 1))).toBe('No te queda oro para más tropas.');
    expect(motivo((p) => mios(p).forEach((t) => (t.reclutadasEsteTurno = t.poblacion)))).toBe(
      'Aquí ya no caben más tropas nuevas en este turno.',
    );
    expect(motivo((p) => (p.jugadores[0]!.capital = null))).toBe(
      'Sin camino hasta tu capital, aquí no puedes reclutar.',
    );
  });
});

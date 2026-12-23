import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS, VECINOS, type EstadoPartida, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import {
  alcanza,
  aliadoEn,
  conquistables,
  opcionesPropias,
  planesContra,
  planesDesde,
} from '../src/partida/ordenes';

/** Mi turno en una partida de muestra, con los cambios que se pidan. */
function situacion(partidaBase: EstadoPartida, cambiar: (p: EstadoPartida) => void = () => {}) {
  const partida = structuredClone(partidaBase);
  cambiar(partida);
  const vista = motor.vistaPara(partida, 'j1');
  return { partida, vista, opciones: opcionesPropias(motor, vista) };
}
const contra = (id: TerritorioId, cambiar?: (p: EstadoPartida) => void) =>
  planesContra(situacion(ESCENARIOS.miTurno.partida, cambiar).opciones, id);

describe('planes de ataque', () => {
  it('cuenta con las tropas libres y con las nuevas', () => {
    expect(contra('ne-c')).toEqual([
      { origen: 'no-c', destino: 'ne-c', coste: 3, libres: 3, maximo: 7 },
    ]);
    const [mexico] = contra('so-d');
    expect(mexico).toMatchObject({ coste: 4, libres: 3, maximo: 7 });
    expect(alcanza(mexico!)).toBe(true);
    const [fuerte] = contra('so-d', (p) => (p.territorios['so-d'].tropas = 7));
    expect(alcanza(fuerte!)).toBe(false);
  });

  it('pone primero el origen en el que hay que reforzar menos', () => {
    expect(contra('no-f').map((p) => p.origen)).toEqual(['no-c', 'no-e']);
    expect(contra('no-f', (p) => (p.territorios['no-e'].tropas = 6))[0]!.origen).toBe('no-e');
  });

  it('un origen agotado sirve si se refuerza', () => {
    const [plan] = contra('ne-c', (p) => (p.territorios['no-c'].agotadas = 4));
    expect(plan).toMatchObject({ libres: 0, maximo: 4 });
    expect(alcanza(plan!)).toBe(true);
  });

  it('no hay planes contra un aliado ni contra lo que no está al lado', () => {
    const { opciones, vista } = situacion(ESCENARIOS.socio.partida);
    expect(planesContra(opciones, 'ne-c')).toEqual([]);
    expect(aliadoEn(vista, 'ne-c')?.apodo).toBe('Leo');
    expect(aliadoEn(vista, 'so-d')).toBeNull();
    expect(aliadoEn(vista, 'no-a')).toBeNull();
    expect(contra('se-a')).toEqual([]);
  });
});

describe('conquistables', () => {
  it('son los que brillan, y todos se conquistan con la orden que se propone', () => {
    for (const { partida: base } of [ESCENARIOS.miTurno, ESCENARIOS.cerco, ESCENARIOS.cargado]) {
      const { partida, opciones } = situacion(base);
      const brillan = conquistables(opciones);
      expect(brillan.size).toBeGreaterThan(0);
      for (const destino of brillan) {
        const { origen, coste, libres } = planesContra(opciones, destino)[0]!;
        let estado = partida;
        if (coste > libres) {
          const r = motor.aplicarAccion(estado, 'j1', {
            tipo: 'reforzar',
            territorio: origen,
            tropas: coste - libres,
          });
          if (!r.ok) throw new Error(r.error.mensaje);
          estado = r.estado;
        }
        const r = motor.aplicarAccion(estado, 'j1', { tipo: 'atacar', origen, destino, tropas: coste });
        expect(r.ok && r.estado.territorios[destino].dueno).toBe('j1');
      }
    }
  });

  it('lo que no brilla no se puede conquistar desde ningún sitio', () => {
    const { partida, opciones, vista } = situacion(ESCENARIOS.miTurno.partida);
    const brillan = conquistables(opciones);
    const { tropasNuevas } = partida.jugadores[0]!;
    for (const destino of TERRITORIO_IDS) {
      if (brillan.has(destino) || vista.territorios[destino].dueno === 'j1') continue;
      for (const origen of VECINOS[destino]) {
        if (vista.territorios[origen].dueno !== 'j1') continue;
        const reforzado = motor.aplicarAccion(partida, 'j1', {
          tipo: 'reforzar',
          territorio: origen,
          tropas: tropasNuevas,
        });
        if (!reforzado.ok) throw new Error(reforzado.error.mensaje);
        const tropas = motor.coste(vista, destino);
        expect(
          motor.aplicarAccion(reforzado.estado, 'j1', { tipo: 'atacar', origen, destino, tropas }).ok,
        ).toBe(false);
      }
    }
  });

  it('un territorio que no es mío no tiene planes', () => {
    expect(planesDesde(situacion(ESCENARIOS.miTurno.partida).opciones, 'ne-c')).toEqual([]);
  });
});

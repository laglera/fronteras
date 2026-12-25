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
    expect(contra('canada-este')).toEqual([
      { origen: 'groenlandia', destino: 'canada-este', coste: 6, libres: 6, maximo: 17 },
    ]);
    const [islas] = contra('islas-britanicas');
    expect(islas).toMatchObject({ coste: 7, libres: 5, maximo: 16 });
    expect(alcanza(islas!)).toBe(true);
    const [fuerte] = contra('islas-britanicas', (p) => (p.territorios['islas-britanicas'].tropas = 14));
    expect(alcanza(fuerte!)).toBe(false);
  });

  it('pone primero el origen en el que hay que reforzar menos', () => {
    expect(contra('magreb').map((p) => p.origen)).toEqual(['egipto-y-libia', 'espana-y-francia']);
    expect(contra('magreb', (p) => (p.territorios['espana-y-francia'].tropas = 10))[0]!.origen).toBe('espana-y-francia');
  });

  it('un origen agotado sirve si se refuerza', () => {
    const [plan] = contra('canada-este', (p) => (p.territorios['groenlandia'].agotadas = 9));
    expect(plan).toMatchObject({ libres: 0, maximo: 11 });
    expect(alcanza(plan!)).toBe(true);
  });

  it('no hay planes contra un aliado ni contra lo que no está al lado', () => {
    const { opciones, vista } = situacion(ESCENARIOS.socio.partida);
    expect(planesContra(opciones, 'canada-este')).toEqual([]);
    expect(aliadoEn(vista, 'canada-este')?.apodo).toBe('Leo');
    expect(aliadoEn(vista, 'china')).toBeNull();
    expect(aliadoEn(vista, 'europa-central')).toBeNull();
    expect(contra('australia')).toEqual([]);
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
    expect(planesDesde(situacion(ESCENARIOS.miTurno.partida).opciones, 'canada-este')).toEqual([]);
  });
});

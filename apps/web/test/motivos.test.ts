import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS, VECINOS, type EstadoPartida, type TerritorioId } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { motivoPactos, motivoVacio, opcionesPropias, type Paso } from '../src/partida/pasos';

/** Mi turno en una partida de muestra, con los cambios que se pidan. */
function situacion(cambiar: (p: EstadoPartida) => void) {
  const partida = structuredClone(ESCENARIOS.miTurno.partida);
  cambiar(partida);
  const vista = motor.vistaPara(partida, 'j1');
  const opciones = opcionesPropias(motor, vista);
  return { opciones, motivo: (paso: Paso) => motivoVacio(vista, opciones, paso) };
}
const mios = (p: EstadoPartida) => Object.values(p.territorios).filter((t) => t.dueno === 'j1');
const conAjenos = (p: EstadoPartida, id: TerritorioId) =>
  VECINOS[id].some((v) => p.territorios[v].dueno !== 'j1');

/** Todo lo que no es mío pasa a ser de Leo, con quien hay un pacto. */
function rodeadoDeSocios(p: EstadoPartida) {
  for (const t of Object.values(p.territorios)) if (t.dueno !== 'j1') t.dueno = 'j2';
  p.pactos = [
    { id: 'p1', tipo: 'alianza', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
  ];
}

const SOCIOS = 'Solo tienes al lado territorios de tus socios de pacto.';
const LEJOS = 'Las tropas que te quedan no llegan a ningún enemigo.';

describe('por qué no se puede atacar', () => {
  it('habla de los socios solo si no hay nadie más al lado de ningún territorio', () => {
    expect(situacion(rodeadoDeSocios).motivo('atacar')).toBe(SOCIOS);
  });

  it('con socios junto a unas tropas y enemigos junto a otras agotadas, no culpa al pacto', () => {
    const { motivo } = situacion((p) => {
      rodeadoDeSocios(p);
      // Rusia deja de ser del socio: solo la alcanzan los Países Nórdicos, que ya han actuado.
      p.territorios['ne-c'].dueno = null;
      p.territorios['no-c'].agotadas = p.territorios['no-c'].tropas;
    });
    expect(motivo('atacar')).toBe(LEJOS);
  });

  it('distingue tropas que ya han actuado, muy pocas y las dos cosas a la vez', () => {
    const agotar = (p: EstadoPartida) => mios(p).forEach((t) => (t.agotadas = t.tropas));
    const dejarUna = (p: EstadoPartida) => mios(p).forEach((t) => (t.tropas = 1));
    expect(situacion(agotar).motivo('atacar')).toBe('Tus tropas junto a enemigos ya han actuado.');
    expect(situacion(dejarUna).motivo('atacar')).toBe(
      'Tienes muy pocas tropas junto a enemigos para atacar.',
    );
    expect(
      situacion((p) => {
        agotar(p);
        Object.assign(p.territorios['no-c'], { tropas: 1, agotadas: 0 });
      }).motivo('atacar'),
    ).toBe('Tus tropas junto a enemigos ya han actuado o son muy pocas.');
  });

  it('con tropas libres solo en el interior, dice que no llegan', () => {
    const { motivo } = situacion((p) => {
      for (const t of mios(p)) if (conAjenos(p, t.id)) t.agotadas = t.tropas;
    });
    expect(motivo('atacar')).toBe(LEJOS);
    // Pero sí se pueden mover hasta la frontera.
    expect(motivo('mover')).toBeNull();
  });

  it('sin nadie al lado no habla ni de socios ni de tropas', () => {
    const { motivo } = situacion((p) => {
      for (const id of TERRITORIO_IDS) p.territorios[id].dueno = 'j1';
    });
    expect(motivo('atacar')).toBe('Ninguno de tus territorios tiene al lado a quién atacar.');
  });

  it('nunca culpa a los socios si alguno de los vecinos se puede atacar', () => {
    // Todas las mezclas de tropas agotadas y enemigos entre los territorios propios.
    const propios = mios(ESCENARIOS.miTurno.partida).map((t) => t.id);
    for (let mezcla = 0; mezcla < 2 ** propios.length; mezcla++) {
      const { opciones, motivo } = situacion((p) => {
        rodeadoDeSocios(p);
        p.territorios['no-f'].dueno = null;
        propios.forEach((id, i) => {
          if (mezcla & (1 << i)) p.territorios[id].agotadas = p.territorios[id].tropas;
        });
      });
      const ataca = [...opciones.values()].some(
        (o) => !o.atacar.motivo && o.atacar.destinos.some((d) => !d.motivo),
      );
      expect([mezcla, motivo('atacar') === null]).toEqual([mezcla, ataca]);
      expect(motivo('atacar')).not.toBe(SOCIOS);
    }
  });

  it('un territorio con vecinos propios y socios no dice que todos sean socios', () => {
    const { opciones } = situacion(rodeadoDeSocios);
    expect(motivoPactos(opciones, 'no-c')).toBe(
      'Al lado solo tiene territorios tuyos y de tus socios de pacto.',
    );
  });
});

describe('por qué no se puede reclutar o mover', () => {
  it('al reclutar distingue falta de oro, tope del turno y falta de suministro', () => {
    expect(situacion((p) => (p.jugadores[0]!.oro = 1)).motivo('reclutar')).toBe(
      'No tienes oro para reclutar.',
    );
    const maximaFortificacion = (p: EstadoPartida) =>
      mios(p).forEach((t) => (t.fortificacion = 2));
    const llenos = (p: EstadoPartida) => {
      maximaFortificacion(p);
      mios(p).forEach((t) => (t.reclutadasEsteTurno = Math.floor(t.poblacion / 2)));
    };
    expect(situacion(llenos).motivo('reclutar')).toBe(
      'Ya has reclutado todo lo que cabe en este turno.',
    );
    expect(
      situacion((p) => {
        maximaFortificacion(p);
        p.jugadores[0]!.capital = null;
      }).motivo('reclutar'),
    ).toBe('Sin conexión con tu capital no puedes reclutar.');
  });

  it('con tropas libres en un territorio suelto no dice que falten tropas', () => {
    const { motivo } = situacion((p) => {
      for (const t of mios(p)) if (t.id !== 'no-a') t.dueno = null;
    });
    expect(motivo('mover')).toBe('Las tropas que te quedan no tienen al lado otro territorio tuyo.');
    expect(situacion((p) => mios(p).forEach((t) => (t.tropas = 1))).motivo('mover')).toBe(
      'No tienes tropas libres para mover.',
    );
  });
});

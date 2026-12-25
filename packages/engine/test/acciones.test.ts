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
import {
  codigo,
  con,
  conJugador,
  evento,
  hacer,
  idDe,
  nueva,
  reparto,
  terminar,
  tipos,
} from './ayudas';

/** Todos los territorios tienen 5 tropas: pueden salir 2 y conquistarlos cuesta 8. */
const base = () =>
  conJugador(
    reparto(4, [['groenlandia', 'canada-este', 'magreb'], ['siberia'], ['argentina-y-chile']]),
    0,
    { tropasNuevas: 6 },
  );

const reforzar = (territorio: TerritorioId, tropas: number): Accion => ({
  tipo: 'reforzar',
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

describe('reforzar', () => {
  it('gasta las tropas recibidas, en uno o varios territorios, y pueden actuar', () => {
    const { estado, eventos } = hacer(base(), reforzar('groenlandia', 4));
    expect(estado.jugadores[0]!.tropasNuevas).toBe(2);
    expect(estado.territorios['groenlandia']).toMatchObject({ tropas: 9, agotadas: 0 });
    expect(eventos).toEqual([
      {
        tipo: 'refuerzo',
        jugadorId: idDe(estado, 0),
        territorio: 'groenlandia',
        tropas: 4,
        automatica: false,
      },
    ]);
    expect(codigo(estado, mover('groenlandia', 'canada-este', 6))).toBeNull();
    expect(codigo(estado, reforzar('magreb', 2))).toBeNull();
  });

  it('no deja reforzar más de las que quedan ni en territorio ajeno', () => {
    expect(mensaje(base(), reforzar('groenlandia', 7))).toBe('Solo te quedan 6 tropas nuevas.');
    const una = conJugador(base(), 0, { tropasNuevas: 1 });
    expect(mensaje(una, reforzar('groenlandia', 2))).toBe('Solo te queda 1 tropa nueva.');
    const nada = conJugador(base(), 0, { tropasNuevas: 0 });
    expect(codigo(nada, reforzar('groenlandia', 1))).toBe('sinTropasNuevas');
    expect(codigo(base(), reforzar('siberia', 1))).toBe('territorioAjeno');
  });

  it('al terminar el turno, las que quedan van de una en una a lo peor defendido de la frontera', () => {
    // groenlandia queda en el interior; canada-este, paises-nordicos y magreb tocan a otros.
    const estado = con(
      conJugador(
        reparto(4, [
          ['groenlandia', 'canada-este', 'paises-nordicos', 'magreb'],
          ['siberia'],
          ['argentina-y-chile'],
        ]),
        0,
        {
          tropasNuevas: 6,
        },
      ),
      {
        groenlandia: { tropas: 3 },
        'canada-este': { tropas: 3 },
        'paises-nordicos': { tropas: 4 },
        magreb: { tropas: 9 },
      },
    );
    const { estado: fin, eventos } = terminar(estado);
    expect(fin.jugadores[0]!.tropasNuevas).toBe(0);
    expect(fin.territorios['groenlandia'].tropas).toBe(3);
    expect(fin.territorios['canada-este'].tropas).toBe(7);
    expect(fin.territorios['paises-nordicos'].tropas).toBe(6);
    expect(fin.territorios['magreb'].tropas).toBe(9);
    expect(tipos(eventos)).toEqual(['refuerzo', 'refuerzo', 'turnoTerminado', 'turnoIniciado']);
    expect(evento(eventos, 'refuerzo')).toMatchObject({ automatica: true });
  });
});

describe('mover', () => {
  it('agota las tropas que se mueven y no las demás', () => {
    const inicial = con(base(), { groenlandia: { agotadas: 1 }, 'canada-este': { agotadas: 2 } });
    const { estado } = hacer(inicial, mover('groenlandia', 'canada-este', 2));
    expect(estado.territorios['groenlandia']).toMatchObject({ tropas: 3, agotadas: 1 });
    expect(estado.territorios['canada-este']).toMatchObject({ tropas: 7, agotadas: 4 });
  });

  it('deja siempre 3 tropas y no usa las agotadas', () => {
    expect(codigo(base(), mover('groenlandia', 'canada-este', 2))).toBeNull();
    expect(mensaje(base(), mover('groenlandia', 'canada-este', 3))).toBe(
      'Desde Groenlandia puedes enviar como máximo 2 tropas. En cada territorio se quedan siempre 3 tropas.',
    );
    const cansado = con(base(), { groenlandia: { tropas: 9, agotadas: 7 } });
    expect(codigo(cansado, mover('groenlandia', 'canada-este', 2))).toBeNull();
    expect(mensaje(cansado, mover('groenlandia', 'canada-este', 3))).toContain('descansan');
    const justo = con(base(), { groenlandia: { tropas: 3 } });
    expect(mensaje(justo, mover('groenlandia', 'canada-este', 1))).toContain(
      'no hay tropas libres',
    );
  });

  it('solo entre territorios propios y vecinos', () => {
    expect(codigo(base(), mover('groenlandia', 'magreb', 1))).toBe('noSonVecinos');
    expect(codigo(base(), mover('groenlandia', 'groenlandia', 1))).toBe('noSonVecinos');
    expect(codigo(base(), mover('groenlandia', 'paises-nordicos', 1))).toBe('territorioAjeno');
    expect(codigo(base(), mover('siberia', 'lejano-oriente', 1))).toBe('territorioAjeno');
  });

  it.each([0, -1, 1.5, Number.NaN])('rechaza la cantidad %d', (tropas) => {
    expect(codigo(base(), mover('groenlandia', 'canada-este', tropas))).toBe('cantidadInvalida');
  });
});

describe('atacar', () => {
  const fuerte = (tropas = 14) => con(base(), { groenlandia: { tropas } });

  it('cuesta las tropas que defienden más las 3 que se quedan', () => {
    expect(motor.coste(base(), 'paises-nordicos')).toBe(8);
    expect(motor.coste(con(base(), { 'paises-nordicos': { tropas: 2 } }), 'paises-nordicos')).toBe(
      5,
    );
    expect(mensaje(fuerte(), atacar('groenlandia', 'paises-nordicos', 7))).toBe(
      'Conquistar Países Nórdicos cuesta 8 tropas.',
    );
  });

  it('caen tantas como defendían y las demás ocupan y descansan', () => {
    const { estado, eventos } = hacer(fuerte(), atacar('groenlandia', 'paises-nordicos', 9));
    const yo = idDe(estado, 0);
    expect(estado.territorios['paises-nordicos']).toEqual({
      id: 'paises-nordicos',
      dueno: yo,
      tropas: 4,
      agotadas: 4,
    });
    expect(estado.territorios['groenlandia']).toMatchObject({ tropas: 5, agotadas: 0 });
    expect(eventos).toEqual([
      {
        tipo: 'conquista',
        jugadorId: yo,
        defensor: idDe(estado, 3),
        origen: 'groenlandia',
        destino: 'paises-nordicos',
        enviadas: 9,
        bajas: 5,
      },
    ]);
  });

  it('avisa cuando completa un continente o le falta uno', () => {
    const estado = con(
      reparto(4, [['peru-y-bolivia', 'argentina-y-chile'], ['siberia'], ['groenlandia']]),
      { 'argentina-y-chile': { tropas: 30 } },
    );
    const casi = hacer(estado, atacar('argentina-y-chile', 'brasil', 20));
    expect(casi.eventos.at(-1)).toEqual({
      tipo: 'continenteCasi',
      jugadorId: idDe(estado, 0),
      continente: 'sudamerica',
      falta: 'colombia-y-venezuela',
    });
    const siguiente = con(casi.estado, { brasil: { agotadas: 0 } });
    expect(hacer(siguiente, atacar('brasil', 'colombia-y-venezuela', 8)).eventos.at(-1)).toEqual({
      tipo: 'continenteCompleto',
      jugadorId: idDe(estado, 0),
      continente: 'sudamerica',
    });
  });

  it('nunca depende del azar', () => {
    const resultados = [1, 2, 3].map(
      (semilla) =>
        hacer({ ...fuerte(), semilla }, atacar('groenlandia', 'paises-nordicos', 8)).estado
          .territorios,
    );
    expect(new Set(resultados.map((t) => JSON.stringify(t))).size).toBe(1);
  });

  it('exige un vecino ajeno y tropas libres', () => {
    expect(codigo(base(), atacar('groenlandia', 'canada-este', 1))).toBe('territorioPropio');
    expect(codigo(base(), atacar('groenlandia', 'siberia', 9))).toBe('noSonVecinos');
    expect(mensaje(fuerte(10), atacar('groenlandia', 'paises-nordicos', 8))).toContain(
      'como máximo 7 tropas',
    );
    expect(codigo(fuerte(11), atacar('groenlandia', 'paises-nordicos', 8))).toBeNull();
  });
});

describe('primera ronda', () => {
  const primera = { ...con(base(), { groenlandia: { tropas: 20 } }), ronda: 1 };

  it('se refuerza y se mueve, pero no se ataca, y se dice por qué', () => {
    expect(codigo(primera, reforzar('groenlandia', 2))).toBeNull();
    expect(codigo(primera, mover('groenlandia', 'canada-este', 2))).toBeNull();
    const ataque = atacar('groenlandia', 'paises-nordicos', 8);
    expect(codigo(primera, ataque)).toBe('rondaSinAtaques');
    expect(mensaje(primera, ataque)).toBe('En la primera ronda no se puede atacar.');
    expect(
      motor.opcionesTerritorio(primera, idDe(primera, 0), 'groenlandia').atacar,
    ).toMatchObject({ maximo: 0, motivo: { codigo: 'rondaSinAtaques' } });
    expect(codigo({ ...primera, ronda: 2 }, ataque)).toBeNull();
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
    const estado = con(base(), { groenlandia: { tropas: 14 } });
    const copia = structuredClone(estado);
    const acciones: Accion[] = [
      reforzar('groenlandia', 2),
      mover('groenlandia', 'canada-este', 2),
      atacar('groenlandia', 'paises-nordicos', 8),
      { tipo: 'terminarTurno' },
    ];
    for (const accion of acciones) hacer(estado, accion);
    motor.vistaPara(estado, idDe(estado, 0));
    motor.opcionesTerritorio(estado, idDe(estado, 0), 'groenlandia');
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
    comprobarMaximo(o.reforzar.maximo, (n) => reforzar(territorio, n));
    expect(o.reforzar.maximo > 0).toBe(o.reforzar.motivo === null);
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
          if (o.reforzar.maximo > 0) posibles.push(reforzar(id, o.reforzar.maximo));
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
    const ajeno = motor.opcionesTerritorio(estado, yo, 'siberia');
    expect(ajeno.mover.motivo?.codigo).toBe('territorioAjeno');
    expect(ajeno.atacar.destinos).toEqual([]);
    const aislado = motor.opcionesTerritorio(estado, yo, 'magreb');
    expect(aislado.mover.motivo?.codigo).toBe('noSonVecinos');
    expect(motor.opcionesTerritorio(estado, yo, 'groenlandia').atacar).toMatchObject({
      maximo: 2,
      motivo: null,
      destinos: [
        { territorio: 'paises-nordicos', coste: 8, motivo: { codigo: 'tropasInsuficientes' } },
      ],
    });
    const cansado = con(estado, { groenlandia: { agotadas: 5 } });
    expect(motor.opcionesTerritorio(cansado, yo, 'groenlandia').atacar).toMatchObject({
      maximo: 0,
      motivo: { codigo: 'tropasInsuficientes' },
    });
    const otro = motor.opcionesTerritorio(estado, idDe(estado, 1), 'siberia');
    expect(otro.atacar.motivo?.codigo).toBe('noEsTuTurno');
  });
});

import type { EstadoPartida, OperacionDiplomatica, Territorio } from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
import { motor } from '../src/index';
import { con, conJugador, hacer, idDe, nueva, reparto, terminar } from './ayudas';

const elegir = (estado: EstadoPartida, asiento: number) =>
  motor.elegirDiplomaciaBot(motor.vistaPara(estado, idDe(estado, asiento)), estado.semilla);

function operar(estado: EstadoPartida, asiento: number, operacion: OperacionDiplomatica) {
  const r = motor.aplicarDiplomacia(estado, idDe(estado, asiento), operacion);
  if (!r.ok) throw new Error(r.error.mensaje);
  return r.estado;
}

const proponer = (estado: EstadoPartida, de: number, para: number) =>
  operar(estado, de, { tipo: 'proponer', para: idDe(estado, para) });

/** Firma una alianza sin preguntar al bot. */
function aliar(estado: EstadoPartida, de: number, para: number) {
  const propuesto = proponer(estado, de, para);
  const propuestaId = propuesto.propuestas[0]!.id;
  return operar(propuesto, para, { tipo: 'responder', propuestaId, aceptar: true });
}

/** Pregunta al bot hasta que no quiera nada, como el servidor. */
function negociar(estado: EstadoPartida, asiento: number) {
  const operaciones: OperacionDiplomatica[] = [];
  for (let eleccion = elegir(estado, asiento); eleccion; eleccion = elegir(estado, asiento)) {
    operaciones.push(eleccion);
    expect(operaciones.length).toBeLessThan(10);
    estado = operar(estado, asiento, eleccion);
  }
  return { estado, operaciones };
}

describe('respuestas del bot', () => {
  it('acepta fuera de su turno a quien no le saca mucha ventaja', () => {
    const { estado, operaciones } = negociar(proponer(nueva(4), 0, 2), 2);
    expect(operaciones).toMatchObject([{ tipo: 'responder', aceptar: true }]);
    expect(estado.pactos).toHaveLength(1);
  });

  it('rechaza a quien va muy por delante', () => {
    const desigual = reparto(4, [
      ['groenlandia', 'canada-este', 'paises-nordicos'],
      ['siberia'],
      ['argentina-y-chile'],
      ['australia'],
    ]);
    const { estado, operaciones } = negociar(proponer(desigual, 0, 2), 2);
    expect(operaciones).toMatchObject([{ tipo: 'responder', aceptar: false }]);
    expect(estado).toMatchObject({ pactos: [], propuestas: [] });
  });

  it('responde a todas aunque solo quepa una', () => {
    let estado = proponer(nueva(4), 0, 3);
    estado = proponer(estado, 1, 3);
    estado = proponer(estado, 2, 3);
    const final = negociar(estado, 3).estado;
    expect(final.pactos).toHaveLength(1);
    expect(final.propuestas).toEqual([]);
  });

  it('rechaza sin fallar lo que ya no se puede firmar', () => {
    const vetado = conJugador(proponer(nueva(4), 0, 2), 2, { sinPactosHastaRonda: 3 });
    expect(elegir(vetado, 2)).toMatchObject({ tipo: 'responder', aceptar: false });
  });
});

describe('propuestas del bot', () => {
  it('a veces propone en su turno, a un vecino y sin insistir mientras espera', () => {
    let propuestas = 0;
    const turnos = 60;
    for (let numero = 1; numero <= turnos; numero++) {
      // Los vecinos del primero son el cuarto y alguien que no juega.
      const inicial = reparto(4, [
        ['espana-y-francia'],
        ['siberia'],
        ['australia'],
        ['magreb'],
      ]);
      const estado = { ...inicial, semilla: numero, turno: { ...inicial.turno, numero } };
      const { operaciones } = negociar(estado, 0);
      if (operaciones.length === 0) continue;
      propuestas++;
      expect(operaciones).toMatchObject([{ tipo: 'proponer', para: idDe(estado, 3) }]);
      expect(elegir(estado, 1)).toBeNull();
    }
    expect(propuestas).toBeGreaterThan(0);
    expect(propuestas).toBeLessThan(turnos / 2);
  });

  it('con 2 jugadores no negocia', () => {
    for (let semilla = 0; semilla < 20; semilla++) expect(elegir(nueva(2, semilla), 0)).toBeNull();
  });
});

describe('el bot con aliados', () => {
  // El primero solo tiene al lado a su aliado; África Oriental queda en el interior.
  const rodeado = (cambios: Partial<Territorio>) => {
    const estado = con(
      reparto(4, [
        ['africa-oriental', 'africa-central', 'africa-austral'],
        ['egipto-y-libia', 'africa-occidental', 'indonesia-y-filipinas'],
        ['groenlandia'],
        ['siberia'],
      ]),
      {
        'africa-central': { tropas: 30 },
        'africa-austral': { tropas: 30 },
        'africa-oriental': cambios,
      },
    );
    return aliar(conJugador(estado, 0, { tropasNuevas: 3 }), 0, 1);
  };
  const jugarTurno = (estado: EstadoPartida) => {
    const { numero } = estado.turno;
    const acciones = [];
    while (estado.turno.numero === numero && estado.fase === 'enCurso') {
      const accion = motor.elegirAccionBot(
        motor.vistaPara(estado, estado.turno.jugadorId),
        estado.semilla,
      );
      acciones.push(accion);
      expect(acciones.length).toBeLessThan(100);
      estado = hacer(estado, accion).estado;
    }
    return { estado, acciones };
  };

  it('no ataca a su aliado, pero sigue preparándose y termina el turno', () => {
    const { acciones } = jugarTurno(rodeado({ tropas: 20 }));
    const usadas = acciones.map((a) => a.tipo);
    expect(usadas).not.toContain('atacar');
    expect(usadas).toContain('reforzar');
    expect(usadas).toContain('mover');
    expect(usadas.at(-1)).toBe('terminarTurno');
  });

  it('vuelve a atacarle cuando vence la alianza', () => {
    let estado = rodeado({ tropas: 20 });
    while (estado.pactos.length > 0) estado = terminar(estado).estado;
    expect(jugarTurno(estado).acciones[0]?.tipo).toBe('atacar');
  });

  it('refuerza donde puede atacar y no junto a su aliado', () => {
    // Desde África Austral solo se llega al aliado; desde África Central, a otros.
    const estado = aliar(
      conJugador(
        reparto(4, [
          ['africa-oriental', 'africa-central', 'africa-austral'],
          ['siberia'],
          ['indonesia-y-filipinas', 'australia'],
          ['japon-y-corea'],
        ]),
        0,
        { tropasNuevas: 4 },
      ),
      0,
      2,
    );
    const { acciones } = jugarTurno(estado);
    expect(acciones.map((a) => a.tipo)).toContain('reforzar');
    for (const accion of acciones) {
      if (accion.tipo === 'reforzar') expect(accion.territorio).not.toBe('africa-austral');
      if (accion.tipo === 'atacar') expect(accion.destino).not.toBe('indonesia-y-filipinas');
    }
  });
});

it('una partida entera entre bots que negocian se repite igual con la misma semilla', () => {
  const jugar = () => {
    let estado = nueva(4, 21);
    let turno = 0;
    let firmados = 0;
    while (estado.fase === 'enCurso') {
      if (estado.turno.numero !== turno) {
        turno = estado.turno.numero;
        const antes = estado.siguienteId;
        for (const asiento of [0, 1, 2, 3, 0, 1, 2, 3]) {
          estado = negociar(estado, asiento).estado;
        }
        firmados += estado.siguienteId - antes;
      }
      const vista = motor.vistaPara(estado, estado.turno.jugadorId);
      estado = hacer(estado, motor.elegirAccionBot(vista, estado.semilla)).estado;
    }
    return { estado, firmados };
  };
  const primera = jugar();
  expect(primera.firmados).toBeGreaterThan(0);
  expect(jugar()).toEqual(primera);
});

import {
  TERRITORIO_IDS,
  esquemaEstado,
  esquemaEvento,
  esquemaOperacion,
  esquemaVista,
  type EstadoPartida,
  type Evento,
  type Exito,
  type JugadorId,
  type OperacionDiplomatica,
} from '@fronteras/shared';
import { describe, expect, it } from 'vitest';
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

/** Aplica una operación y exige que sea válida y que todo lo que sale cumpla los esquemas. */
function operar(estado: EstadoPartida, asiento: number, operacion: OperacionDiplomatica): Exito {
  const id = idDe(estado, asiento);
  const antes = structuredClone(estado);
  expect(esquemaOperacion.parse(operacion)).toEqual(operacion);
  expect(motor.comprobarDiplomacia(motor.vistaPara(estado, id), operacion)).toBeNull();
  const r = motor.aplicarDiplomacia(estado, id, operacion);
  if (!r.ok) throw new Error(r.error.mensaje);
  expect(estado).toEqual(antes);
  expect(esquemaEstado.parse(r.estado)).toEqual(r.estado);
  for (const e of r.eventos) expect(esquemaEvento.parse(e)).toEqual(e);
  return r;
}

/** Código del rechazo, comprobando que la consulta de la interfaz dice lo mismo. */
function rechazo(estado: EstadoPartida, asiento: number, operacion: OperacionDiplomatica) {
  const id = idDe(estado, asiento);
  const r = motor.aplicarDiplomacia(estado, id, operacion);
  const error = r.ok ? null : r.error;
  expect(motor.comprobarDiplomacia(motor.vistaPara(estado, id), operacion)).toEqual(error);
  return error?.codigo ?? null;
}

const propuestaPara = (estado: EstadoPartida, para: number) =>
  ({ tipo: 'proponer', para: idDe(estado, para) }) as const;

const proponer = (estado: EstadoPartida, de: number, para: number) =>
  operar(estado, de, propuestaPara(estado, para)).estado;

const respuesta = (estado: EstadoPartida, aceptar = true, indice = -1) =>
  ({ tipo: 'responder', propuestaId: estado.propuestas.at(indice)!.id, aceptar }) as const;

/** Propone y acepta. */
function firmar(estado: EstadoPartida, de: number, para: number): Exito {
  const propuesto = proponer(estado, de, para);
  return operar(propuesto, para, respuesta(propuesto));
}

const romper = (estado: EstadoPartida, tipo: 'cancelar' | 'traicionar', indice = 0) =>
  ({ tipo, pactoId: estado.pactos[indice]!.id }) as const;

function terminarHasta(estado: EstadoPartida, listo: (e: EstadoPartida) => boolean): Exito {
  const eventos: Evento[] = [];
  while (!listo(estado)) {
    const paso = terminar(estado);
    estado = paso.estado;
    eventos.push(...paso.eventos);
  }
  return { ok: true, estado, eventos };
}

describe('proponer y responder', () => {
  it('se puede fuera del turno, sin tocar nada más del estado', () => {
    const inicial = nueva(4);
    const { estado, eventos } = operar(inicial, 2, propuestaPara(inicial, 1));
    const [propuesta] = estado.propuestas;
    expect(propuesta).toMatchObject({ de: idDe(estado, 2), para: idDe(estado, 1) });
    expect(eventos).toEqual([{ tipo: 'pactoPropuesto', propuesta }]);
    expect({ ...estado, propuestas: [] }).toEqual(inicial);
  });

  it('al aceptar en la ronda 1, dura hasta la 4', () => {
    const { estado, eventos } = firmar(nueva(4), 0, 1);
    const [pacto] = estado.pactos;
    expect(pacto).toMatchObject({
      hastaRonda: 4,
      jugadores: [idDe(estado, 0), idDe(estado, 1)],
      canceladoPor: null,
    });
    expect(eventos).toEqual([{ tipo: 'pactoFirmado', pacto }]);
    expect(estado.propuestas).toEqual([]);
  });

  it('la duración cuenta desde la ronda en que se acepta', () => {
    const inicial = { ...nueva(4), ronda: 5 };
    expect(firmar(inicial, 0, 1).estado.pactos[0]!.hastaRonda).toBe(8);
  });

  it('rechazar quita la propuesta y permite repetirla', () => {
    const inicial = nueva(4);
    const propuesto = proponer(inicial, 0, 1);
    const { estado, eventos } = operar(propuesto, 1, respuesta(propuesto, false));
    expect(eventos).toEqual([{ tipo: 'pactoRechazado', propuesta: propuesto.propuestas[0] }]);
    expect(estado).toEqual(inicial);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBeNull();
  });

  it('solo responde el destinatario, y a los demás no se les confirma que exista', () => {
    const estado = proponer(nueva(4), 0, 1);
    expect(rechazo(estado, 0, respuesta(estado))).toBe('propuestaDesconocida');
    const ajena = motor.aplicarDiplomacia(estado, idDe(estado, 2), respuesta(estado));
    const inventada = motor.aplicarDiplomacia(estado, idDe(estado, 2), {
      ...respuesta(estado),
      propuestaId: 'nada',
    });
    expect(ajena).toEqual(inventada);
  });

  it('no admite la misma propuesta dos veces, tampoco cruzada, pero sí a otro', () => {
    const estado = proponer(nueva(4), 0, 1);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBe('propuestaDuplicada');
    expect(rechazo(estado, 1, propuestaPara(estado, 0))).toBe('propuestaDuplicada');
    expect(rechazo(estado, 0, propuestaPara(estado, 2))).toBeNull();
  });

  it('rechaza destinatarios y jugadores imposibles', () => {
    const estado = conJugador(nueva(4), 3, { eliminado: true });
    expect(rechazo(estado, 0, propuestaPara(estado, 0))).toBe('jugadorDesconocido');
    expect(rechazo(estado, 0, propuestaPara(estado, 3))).toBe('jugadorEliminado');
    expect(rechazo(estado, 3, propuestaPara(estado, 0))).toBe('jugadorEliminado');
    const dos = nueva(2);
    const alguien: JugadorId = 'j4';
    expect(motor.aplicarDiplomacia(dos, alguien, propuestaPara(dos, 0))).toMatchObject({
      error: { codigo: 'jugadorDesconocido' },
    });
    expect(rechazo({ ...estado, fase: 'terminada' }, 0, propuestaPara(estado, 1))).toBe(
      'partidaTerminada',
    );
  });
});

describe('máximo de una alianza', () => {
  it('no deja proponer si ya está completa cualquiera de las dos partes', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBe('pactoDuplicado');
    expect(rechazo(estado, 0, propuestaPara(estado, 2))).toBe('limitePactos');
    expect(rechazo(estado, 2, propuestaPara(estado, 1))).toBe('limitePactos');
    expect(rechazo(estado, 2, propuestaPara(estado, 3))).toBeNull();
  });

  it('al llenarse el cupo caducan las propuestas que ya no se podrían aceptar', () => {
    let estado = proponer(nueva(4), 0, 2); // Imposible: 0 firma con 1.
    estado = proponer(estado, 1, 3); // Imposible: 1 firma con 0.
    estado = proponer(estado, 2, 3); // Sigue siendo posible.
    const [primera, segunda, ...posibles] = estado.propuestas;
    const firmado = firmar(estado, 0, 1);
    expect(firmado.eventos).toEqual([
      { tipo: 'pactoFirmado', pacto: firmado.estado.pactos[0] },
      { tipo: 'propuestaCaducada', propuesta: primera },
      { tipo: 'propuestaCaducada', propuesta: segunda },
    ]);
    expect(firmado.estado.propuestas).toEqual(posibles);
    expect(rechazo(firmado.estado, 2, respuesta(estado, true, 0))).toBe('propuestaDesconocida');
  });

  it('el cupo se vuelve a comprobar al aceptar, para las dos partes', () => {
    const propuesto = proponer(nueva(4), 0, 1);
    for (const lleno of [0, 1]) {
      const { pactos } = firmar(nueva(4), lleno, 2).estado;
      const estado = { ...propuesto, pactos };
      expect(rechazo(estado, 1, respuesta(estado))).toBe('limitePactos');
      expect(rechazo(estado, 1, respuesta(estado, false))).toBeNull();
    }
  });
});

describe('caducidad de las propuestas', () => {
  it('caduca al terminar el siguiente turno del destinatario, no antes', () => {
    const propuesto = proponer(nueva(4), 0, 1);
    const suTurno = terminar(propuesto).estado;
    expect(suTurno.propuestas).toHaveLength(1);
    const { estado, eventos } = terminar(suTurno);
    expect(estado.propuestas).toEqual([]);
    expect(tipos(eventos).slice(-3)).toEqual([
      'turnoTerminado',
      'propuestaCaducada',
      'turnoIniciado',
    ]);
    expect(rechazo(estado, 1, respuesta(propuesto))).toBe('propuestaDesconocida');
  });

  it('si llega durante su turno, cuenta el posterior', () => {
    const propuesto = proponer(nueva(4), 1, 0);
    const enCurso = terminar(propuesto).estado;
    expect(enCurso.propuestas).toHaveLength(1);
    const otraVez = terminarHasta(enCurso, (e) => e.turno.jugadorId === idDe(e, 0)).estado;
    expect(rechazo(otraVez, 0, respuesta(otraVez))).toBeNull();
    expect(terminar(otraVez).estado.propuestas).toEqual([]);
  });
});

describe('vencimiento', () => {
  it('vale durante toda su última ronda y termina al acabarla', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    const [pacto] = estado.pactos;
    const ultimo = terminarHasta(estado, (e) => e.ronda === 4 && e.turno.jugadorId === idDe(e, 3));
    expect(ultimo.estado.pactos).toEqual([pacto]);
    const fin = terminar(ultimo.estado);
    expect(fin.estado).toMatchObject({ ronda: 5, pactos: [] });
    expect(evento(fin.eventos, 'pactoTerminado')).toEqual({
      tipo: 'pactoTerminado',
      pacto,
      motivo: 'vencido',
    });
    expect(rechazo(fin.estado, 0, propuestaPara(estado, 2))).toBeNull();
  });
});

describe('cancelar con aviso', () => {
  it('termina al final de la ronda siguiente y sin castigo', () => {
    const { estado: firmado } = firmar(nueva(4), 0, 1);
    const { estado, eventos } = operar(firmado, 1, romper(firmado, 'cancelar'));
    const [pacto] = estado.pactos;
    expect(pacto).toMatchObject({ hastaRonda: 2, canceladoPor: idDe(estado, 1) });
    expect(eventos).toEqual([{ tipo: 'pactoCancelado', pacto, por: idDe(estado, 1) }]);
    expect(estado.territorios).toEqual(firmado.territorios);
    expect(estado.jugadores).toEqual(firmado.jugadores);

    const ronda2 = terminarHasta(estado, (e) => e.ronda === 2).estado;
    expect(ronda2.pactos).toHaveLength(1);
    expect(rechazo(ronda2, 1, propuestaPara(ronda2, 2))).toBe('limitePactos');
    const ronda3 = terminarHasta(ronda2, (e) => e.ronda === 3);
    expect(ronda3.estado.pactos).toEqual([]);
    expect(evento(ronda3.eventos, 'pactoTerminado')?.motivo).toBe('vencido');
  });

  it('no alarga una alianza que ya terminaba antes', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    const ultima = terminarHasta(estado, (e) => e.ronda === 4).estado;
    expect(operar(ultima, 0, romper(ultima, 'cancelar')).estado.pactos[0]!.hastaRonda).toBe(4);
  });

  it('no se cancela dos veces, pero aún se puede traicionar', () => {
    const { estado: firmado } = firmar(nueva(4), 0, 1);
    const { estado } = operar(firmado, 0, romper(firmado, 'cancelar'));
    expect(rechazo(estado, 0, romper(estado, 'cancelar'))).toBe('pactoYaCancelado');
    expect(rechazo(estado, 1, romper(estado, 'cancelar'))).toBe('pactoYaCancelado');
    expect(rechazo(estado, 1, romper(estado, 'traicionar'))).toBeNull();
  });

  it('nadie rompe los pactos de otros', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    expect(rechazo(estado, 2, romper(estado, 'cancelar'))).toBe('pactoDesconocido');
    expect(rechazo(estado, 2, romper(estado, 'traicionar'))).toBe('pactoDesconocido');
  });
});

describe('traicionar', () => {
  it('rompe la alianza al instante, lo saben todos y no toca los territorios', () => {
    const { estado: firmado } = firmar(nueva(4), 0, 1);
    const [pacto] = firmado.pactos;
    const { estado, eventos } = operar(firmado, 1, romper(firmado, 'traicionar'));
    expect(estado.pactos).toEqual([]);
    expect(eventos).toEqual([{ tipo: 'pactoTraicionado', pacto, por: idDe(estado, 1) }]);
    expect(motor.eventosPara(eventos, idDe(estado, 3))).toEqual(eventos);
    expect(estado.territorios).toEqual(firmado.territorios);
  });

  it('veta al traidor, y solo a él, la ronda actual y dos más', () => {
    const { estado: firmado } = firmar(nueva(4), 0, 1);
    const { estado } = operar(firmado, 0, romper(firmado, 'traicionar'));
    expect(estado.jugadores.map((j) => j.sinPactosHastaRonda)).toEqual([3, null, null, null]);
    const ultima = terminarHasta(
      estado,
      (e) => e.ronda === 3 && e.turno.jugadorId === idDe(e, 3),
    ).estado;
    for (const vetado of [estado, ultima]) {
      expect(rechazo(vetado, 0, propuestaPara(vetado, 2))).toBe('pactosVetados');
      expect(rechazo(vetado, 2, propuestaPara(vetado, 0))).toBe('pactosVetados');
      expect(rechazo(vetado, 1, propuestaPara(vetado, 2))).toBeNull();
    }
    const despues = terminar(ultima).estado;
    expect(despues.ronda).toBe(4);
    expect(rechazo(despues, 0, propuestaPara(despues, 2))).toBeNull();
  });

  it('conserva las alianzas de los demás y deja libre a la víctima', () => {
    let { estado } = firmar(nueva(4), 0, 1);
    ({ estado } = firmar(estado, 2, 3));
    const r = operar(estado, 0, romper(estado, 'traicionar'));
    expect(r.estado.pactos).toEqual([estado.pactos[1]]);
    const libre = { ...r.estado, pactos: [] };
    expect(rechazo(libre, 1, propuestaPara(libre, 2))).toBeNull();
  });

  it('el veto se vuelve a comprobar al aceptar, para las dos partes', () => {
    const propuesto = proponer(nueva(4), 0, 1);
    for (const asiento of [0, 1]) {
      const vetado = conJugador(propuesto, asiento, { sinPactosHastaRonda: 1 });
      expect(rechazo(vetado, 1, respuesta(vetado))).toBe('pactosVetados');
    }
    const pasado = conJugador({ ...propuesto, ronda: 2 }, 0, { sinPactosHastaRonda: 1 });
    expect(rechazo(pasado, 1, respuesta(pasado))).toBeNull();
  });
});

describe('ataques entre aliados', () => {
  const ataque = {
    tipo: 'atacar',
    origen: 'africa-central',
    destino: 'egipto-y-libia',
    tropas: 8,
  } as const;
  /** El primero toca al tercero en Egipto y Libia y al segundo en Magreb. Todo cuesta 8. */
  const abierto = () =>
    con(
      reparto(4, [
        ['africa-central', 'africa-occidental'],
        ['magreb', 'siberia'],
        ['egipto-y-libia', 'australia'],
      ]),
      { 'africa-central': { tropas: 12 }, 'africa-occidental': { tropas: 12 } },
    );

  it('la alianza los impide hasta que se rompe', () => {
    const libre = abierto();
    expect(codigo(libre, ataque)).toBeNull();
    const { estado } = firmar(libre, 2, 0);
    expect(codigo(estado, ataque)).toBe('pactoVigente');
    const { atacar } = motor.opcionesTerritorio(estado, idDe(estado, 0), 'africa-central');
    expect(atacar.destinos.find((d) => d.territorio === 'egipto-y-libia')?.motivo?.codigo).toBe(
      'pactoVigente',
    );
    const cancelado = operar(estado, 0, romper(estado, 'cancelar')).estado;
    expect(codigo(cancelado, ataque)).toBe('pactoVigente');
    expect(codigo(operar(estado, 0, romper(estado, 'traicionar')).estado, ataque)).toBeNull();
  });

  it('no afecta a los demás rivales', () => {
    const { estado } = firmar(abierto(), 0, 1);
    expect(codigo(estado, ataque)).toBeNull();
    const alAliado = { ...ataque, origen: 'africa-occidental', destino: 'magreb' } as const;
    expect(codigo(estado, alAliado)).toBe('pactoVigente');
    expect(codigo(abierto(), alAliado)).toBeNull();
  });
});

describe('eliminaciones', () => {
  const ataque = {
    tipo: 'atacar',
    origen: 'groenlandia',
    destino: 'canada-este',
    tropas: 30,
  } as const;
  const conVecinos = (duenos: Parameters<typeof reparto>[1]) =>
    con(reparto(4, duenos), { groenlandia: { tropas: 40 } });

  it('termina la alianza del eliminado y conserva las demás', () => {
    // El resto del mapa, entre los dos últimos: nadie llega a la meta.
    const resto = TERRITORIO_IDS.filter((t) => t !== 'groenlandia' && t !== 'canada-este');
    let estado = conVecinos([
      ['groenlandia'],
      ['canada-este'],
      resto.slice(0, 15),
      resto.slice(15),
    ]);
    ({ estado } = firmar(estado, 1, 2));
    ({ estado } = firmar(estado, 0, 3));
    const r = hacer(estado, ataque);
    expect(tipos(r.eventos)).toEqual(['conquista', 'jugadorEliminado', 'pactoTerminado']);
    expect(evento(r.eventos, 'pactoTerminado')).toMatchObject({
      motivo: 'disuelto',
      pacto: estado.pactos[0],
    });
    expect(r.estado.pactos).toEqual([estado.pactos[1]]);
    expect(rechazo(r.estado, 1, propuestaPara(r.estado, 2))).toBe('jugadorEliminado');
    // El aliado del eliminado queda libre, pero 3 sigue con su alianza.
    expect(rechazo(r.estado, 2, propuestaPara(r.estado, 3))).toBe('limitePactos');
  });

  it('con 2 jugadores activos se disuelve todo y no se firma nada más', () => {
    const inicial = conVecinos([['groenlandia'], ['canada-este'], ['argentina-y-chile']]);
    const aliados = hacer(firmar(inicial, 0, 2).estado, ataque);
    expect(tipos(aliados.eventos).slice(-2)).toEqual(['jugadorEliminado', 'pactoTerminado']);
    const r = hacer(proponer(inicial, 0, 2), ataque);
    expect(tipos(r.eventos).slice(-2)).toEqual(['jugadorEliminado', 'propuestaCaducada']);
    expect(aliados.estado.pactos).toEqual([]);
    expect(r.estado).toMatchObject({ fase: 'enCurso', pactos: [], propuestas: [] });
    expect(rechazo(r.estado, 0, propuestaPara(r.estado, 2))).toBe('pactosNoDisponibles');
  });

  it('en una partida de 2 nunca hay pactos', () => {
    const estado = nueva(2);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBe('pactosNoDisponibles');
  });
});

describe('privacidad', () => {
  it('un tercero no nota nada de las propuestas ajenas', () => {
    const inicial = nueva(4);
    const tercero = idDe(inicial, 3);
    const propuesto = operar(inicial, 0, propuestaPara(inicial, 1));
    const rechazado = operar(propuesto.estado, 1, respuesta(propuesto.estado, false));
    for (const { estado, eventos } of [propuesto, rechazado]) {
      const vista = motor.vistaPara(estado, tercero);
      expect(vista).toEqual(motor.vistaPara(inicial, tercero));
      expect(esquemaVista.parse(vista)).toEqual(vista);
      expect(motor.eventosPara(eventos, tercero)).toEqual([]);
    }
    // Ni siquiera por el identificador del siguiente pacto.
    expect(firmar(rechazado.estado, 0, 2).estado.pactos).toEqual(
      firmar(inicial, 0, 2).estado.pactos,
    );
  });
});

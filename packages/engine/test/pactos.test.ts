import {
  esquemaEstado,
  esquemaEvento,
  esquemaOperacion,
  esquemaVista,
  type EstadoPartida,
  type Evento,
  type Exito,
  type JugadorId,
  type OperacionDiplomatica,
  type TipoPacto,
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

const propuestaPara = (estado: EstadoPartida, para: number, pacto: TipoPacto = 'alianza') =>
  ({ tipo: 'proponer', para: idDe(estado, para), pacto }) as const;

const proponer = (estado: EstadoPartida, de: number, para: number, pacto?: TipoPacto) =>
  operar(estado, de, propuestaPara(estado, para, pacto)).estado;

const respuesta = (estado: EstadoPartida, aceptar = true, indice = -1) =>
  ({ tipo: 'responder', propuestaId: estado.propuestas.at(indice)!.id, aceptar }) as const;

/** Propone y acepta. */
function firmar(estado: EstadoPartida, de: number, para: number, pacto?: TipoPacto): Exito {
  const propuesto = proponer(estado, de, para, pacto);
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
    expect(propuesta).toMatchObject({ tipo: 'alianza', de: idDe(estado, 2), para: idDe(estado, 1) });
    expect(eventos).toEqual([{ tipo: 'pactoPropuesto', propuesta }]);
    expect({ ...estado, propuestas: [] }).toEqual(inicial);
  });

  it.each([
    ['noAgresion', 3],
    ['alianza', 4],
  ] as const)('al aceptar en la ronda 1, %s dura hasta la %i', (tipo, hastaRonda) => {
    const inicial = nueva(4);
    const { estado, eventos } = firmar(inicial, 0, 1, tipo);
    const [pacto] = estado.pactos;
    expect(pacto).toMatchObject({
      tipo,
      hastaRonda,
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

  it('no admite la misma propuesta dos veces, tampoco cruzada, pero sí del otro tipo', () => {
    const estado = proponer(nueva(4), 0, 1);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBe('propuestaDuplicada');
    expect(rechazo(estado, 1, propuestaPara(estado, 0))).toBe('propuestaDuplicada');
    expect(rechazo(estado, 0, propuestaPara(estado, 1, 'noAgresion'))).toBeNull();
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

describe('máximo de un pacto por tipo', () => {
  it('no deja proponer si ya está completa cualquiera de las dos partes', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    expect(rechazo(estado, 0, propuestaPara(estado, 1))).toBe('pactoDuplicado');
    expect(rechazo(estado, 0, propuestaPara(estado, 2))).toBe('limitePactos');
    expect(rechazo(estado, 2, propuestaPara(estado, 1))).toBe('limitePactos');
    expect(rechazo(estado, 2, propuestaPara(estado, 3))).toBeNull();
  });

  it('cada tipo tiene su cupo, también entre los mismos dos', () => {
    const { estado } = firmar(firmar(nueva(4), 0, 1).estado, 1, 0, 'noAgresion');
    expect(estado.pactos.map((p) => p.tipo)).toEqual(['alianza', 'noAgresion']);
    expect(new Set(estado.pactos.map((p) => p.id)).size).toBe(2);
  });

  it('al llenarse el cupo caducan las propuestas que ya no se podrían aceptar', () => {
    let estado = proponer(nueva(4), 0, 2); // Imposible: 0 firma con 1.
    estado = proponer(estado, 1, 3); // Imposible: 1 firma con 0.
    estado = proponer(estado, 2, 3); // Sigue siendo posible.
    estado = proponer(estado, 0, 3, 'noAgresion'); // De otro tipo: sigue.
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
    expect(tipos(eventos)).toEqual(['turnoTerminado', 'propuestaCaducada', 'turnoIniciado']);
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
    const { estado } = firmar(nueva(4), 0, 1, 'noAgresion');
    const [pacto] = estado.pactos;
    const ultimo = terminarHasta(
      estado,
      (e) => e.ronda === 3 && e.turno.jugadorId === idDe(e, 3),
    );
    expect(ultimo.estado.pactos).toEqual([pacto]);
    const fin = terminar(ultimo.estado);
    expect(fin.estado).toMatchObject({ ronda: 4, pactos: [] });
    expect(fin.eventos.slice(0, 2)).toEqual([
      { tipo: 'turnoTerminado', jugadorId: idDe(estado, 3) },
      { tipo: 'pactoTerminado', pacto, motivo: 'vencido' },
    ]);
    expect(rechazo(fin.estado, 0, propuestaPara(estado, 2, 'noAgresion'))).toBeNull();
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

  it('no alarga un pacto que ya terminaba antes', () => {
    const { estado } = firmar(nueva(4), 0, 1, 'noAgresion');
    const ultima = terminarHasta(estado, (e) => e.ronda === 3).estado;
    expect(operar(ultima, 0, romper(ultima, 'cancelar')).estado.pactos[0]!.hastaRonda).toBe(3);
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
  it('rompe el pacto al instante y quita 25 de lealtad en todos los territorios propios', () => {
    const { estado: firmado } = firmar(con(nueva(4), { 'ne-b': { lealtad: 10 } }), 0, 1);
    const [pacto] = firmado.pactos;
    const { estado, eventos } = operar(firmado, 1, romper(firmado, 'traicionar'));
    expect(estado.pactos).toEqual([]);
    expect(eventos).toEqual([{ tipo: 'pactoTraicionado', pacto, por: idDe(estado, 1) }]);
    expect(motor.eventosPara(eventos, idDe(estado, 3))).toEqual(eventos);
    for (const [id, antes] of Object.entries(firmado.territorios)) {
      const suyo = antes.dueno === idDe(estado, 1);
      const lealtad = suyo ? Math.max(0, antes.lealtad - 25) : antes.lealtad;
      expect(estado.territorios[antes.id], id).toEqual({ ...antes, lealtad });
    }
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
      expect(rechazo(vetado, 0, propuestaPara(vetado, 2, 'noAgresion'))).toBe('pactosVetados');
      expect(rechazo(vetado, 2, propuestaPara(vetado, 0))).toBe('pactosVetados');
      expect(rechazo(vetado, 1, propuestaPara(vetado, 2))).toBeNull();
    }
    const despues = terminar(ultima).estado;
    expect(despues.ronda).toBe(4);
    expect(rechazo(despues, 0, propuestaPara(despues, 2))).toBeNull();
  });

  it('retira las propuestas del traidor y conserva sus otros pactos', () => {
    let { estado } = firmar(nueva(4), 0, 1);
    ({ estado } = firmar(estado, 0, 2, 'noAgresion'));
    estado = proponer(estado, 1, 3, 'noAgresion');
    const enviada = proponer({ ...estado, pactos: [estado.pactos[0]!] }, 3, 0, 'noAgresion');
    estado = { ...enviada, pactos: estado.pactos };
    const r = operar(estado, 0, romper(estado, 'traicionar'));
    expect(tipos(r.eventos)).toEqual(['pactoTraicionado', 'propuestaCaducada']);
    expect(r.estado.propuestas).toEqual([estado.propuestas[0]]);
    expect(r.estado.pactos).toEqual([estado.pactos[1]]);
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

  it('la revuelta que provoque espera al siguiente inicio de turno', () => {
    const inicial = con(nueva(4), { 'ne-b': { lealtad: 39 }, 'ne-d': { lealtad: 40 } });
    const { estado: firmado } = firmar(inicial, 0, 1);
    const { estado } = operar(firmado, 1, romper(firmado, 'traicionar'));
    expect(estado.territorios['ne-b']).toMatchObject({ dueno: idDe(estado, 1), lealtad: 14 });
    const despues = terminar(estado);
    // 14 + 5 sigue por debajo de 20; 15 + 5, no.
    expect(evento(despues.eventos, 'revuelta')?.territorio).toBe('ne-b');
    expect(despues.estado.territorios['ne-b'].dueno).toBeNull();
    expect(despues.estado.territorios['ne-d'].dueno).toBe(idDe(estado, 1));
  });
});

describe('ataques entre socios', () => {
  const ataque = { tipo: 'atacar', origen: 'no-d', destino: 'so-d', tropas: 2 } as const;

  it.each(['noAgresion', 'alianza'] as const)('%s los impide hasta que se rompe', (tipo) => {
    const libre = nueva(4);
    expect(codigo(libre, ataque)).toBeNull();
    const { estado } = firmar(libre, 2, 0, tipo);
    expect(codigo(estado, ataque)).toBe('pactoVigente');
    const { atacar } = motor.opcionesTerritorio(estado, idDe(estado, 0), 'no-d');
    expect(atacar.destinos.find((d) => d.territorio === 'so-d')?.motivo?.codigo).toBe(
      'pactoVigente',
    );
    expect(motor.vistaPreviaCombate(estado, idDe(estado, 0), ataque)).toMatchObject({
      ok: false,
      error: { codigo: 'pactoVigente' },
    });
    const cancelado = operar(estado, 0, romper(estado, 'cancelar')).estado;
    expect(codigo(cancelado, ataque)).toBe('pactoVigente');
    expect(codigo(operar(estado, 0, romper(estado, 'traicionar')).estado, ataque)).toBeNull();
  });

  it('no afecta a otros rivales ni a los neutrales', () => {
    const { estado } = firmar(nueva(4), 0, 1);
    expect(codigo(estado, ataque)).toBeNull();
    expect(codigo(estado, { ...ataque, origen: 'no-b', destino: 'no-c' })).toBeNull();
  });

  it('con dos pactos entre los mismos, traicionar uno deja en pie el otro', () => {
    const { estado } = firmar(firmar(nueva(4), 0, 2).estado, 0, 2, 'noAgresion');
    const roto = operar(estado, 0, romper(estado, 'traicionar')).estado;
    expect(codigo(roto, ataque)).toBe('pactoVigente');
  });
});

describe('apoyo defensivo', () => {
  // 0 ataca no-f, de 1, desde no-e. De los vecinos de no-f, ne-f y so-f son de 2.
  const ataque = { tipo: 'atacar', origen: 'no-e', destino: 'no-f', tropas: 20 } as const;
  const tablero = () =>
    con(reparto(4, [['no-e'], ['no-f'], ['ne-f', 'so-f', 'so-a'], ['se-a']]), {
      'no-e': { tropas: 40 },
      'ne-f': { tropas: 7, agotadas: 7 },
      'so-f': { tropas: 8 },
      'so-a': { tropas: 90 },
    });

  it('suma la cuarta parte de las tropas vecinas del aliado, redondeada hacia abajo', () => {
    const { estado } = firmar(tablero(), 1, 2);
    const previa = motor.vistaPreviaCombate(estado, idDe(estado, 0), ataque);
    if (!previa.ok) throw new Error(previa.error.mensaje);
    expect(previa.previa).toMatchObject({ apoyoAliado: 3, tropasDefensoras: 5, milicia: 2 });
    expect(previa.previa.defensa.min).toBeCloseTo((5 + 2 + 3) * 0.85);

    const real = hacer(estado, ataque);
    const { informe } = evento(real.eventos, 'combate')!;
    expect(informe.apoyoAliado).toBe(3);
    expect(informe.defensa).toBeGreaterThanOrEqual(8.5);
    // Quien apoya no sufre bajas.
    for (const id of ['ne-f', 'so-f', 'so-a'] as const) {
      expect(real.estado.territorios[id]).toEqual(estado.territorios[id]);
    }
  });

  it('no lo dan la no agresión, un pacto roto ni los aliados de otros', () => {
    const apoyo = (estado: EstadoPartida) =>
      evento(hacer(estado, ataque).eventos, 'combate')!.informe.apoyoAliado;
    expect(apoyo(tablero())).toBe(0);
    expect(apoyo(firmar(tablero(), 1, 2, 'noAgresion').estado)).toBe(0);
    expect(apoyo(firmar(tablero(), 3, 2).estado)).toBe(0);
    const { estado } = firmar(tablero(), 1, 2);
    expect(apoyo(operar(estado, 2, romper(estado, 'traicionar')).estado)).toBe(0);
  });
});

describe('suministro compartido', () => {
  // no-c solo llega a la capital no-a pasando por no-b, que es de 1.
  const partido = () => reparto(4, [['no-a', 'no-c'], ['no-b'], ['so-a'], ['se-a']]);
  const suministro = (estado: EstadoPartida) =>
    motor.vistaPara(estado, idDe(estado, 0)).territorios['no-c'].conSuministro;
  const reclutar = { tipo: 'reclutar', territorio: 'no-c', tropas: 1 } as const;

  it('pasa por los territorios del aliado y se pierde al romper la alianza', () => {
    expect(suministro(partido())).toBe(false);
    const { estado } = firmar(partido(), 0, 1);
    expect(suministro(estado)).toBe(true);
    expect(codigo(estado, reclutar)).toBeNull();
    const roto = operar(estado, 1, romper(estado, 'traicionar')).estado;
    expect(suministro(roto)).toBe(false);
    expect(codigo(roto, reclutar)).toBe('sinSuministro');
    // Con aviso se conserva hasta que el pacto termina de verdad.
    const cancelado = operar(estado, 0, romper(estado, 'cancelar')).estado;
    expect(suministro(cancelado)).toBe(true);
    expect(suministro(terminarHasta(cancelado, (e) => e.ronda === 3).estado)).toBe(false);
  });

  it('no lo da la no agresión, ni sirve sin capital propia', () => {
    expect(suministro(firmar(partido(), 0, 1, 'noAgresion').estado)).toBe(false);
    const { estado } = firmar(partido(), 0, 1);
    expect(suministro(conJugador(estado, 0, { capital: null }))).toBe(false);
  });
});

describe('eliminaciones', () => {
  const ataque = { tipo: 'atacar', origen: 'no-a', destino: 'no-b', tropas: 30 } as const;
  const conVecinos = (duenos: Parameters<typeof reparto>[1]) =>
    con(reparto(4, duenos), { 'no-a': { tropas: 40 } });

  it('limpia los pactos y propuestas del eliminado y conserva los demás', () => {
    let estado = conVecinos([['no-a'], ['no-b'], ['so-a'], ['se-a']]);
    ({ estado } = firmar(estado, 1, 2));
    ({ estado } = firmar(estado, 0, 3, 'noAgresion'));
    estado = proponer(estado, 1, 2, 'noAgresion');
    estado = proponer(estado, 0, 3);
    const r = hacer(estado, ataque);
    expect(tipos(r.eventos)).toEqual([
      'combate',
      'capitalPerdida',
      'jugadorEliminado',
      'pactoTerminado',
      'propuestaCaducada',
    ]);
    expect(evento(r.eventos, 'pactoTerminado')).toMatchObject({
      motivo: 'disuelto',
      pacto: estado.pactos[0],
    });
    expect(r.estado.pactos).toEqual([estado.pactos[1]]);
    expect(r.estado.propuestas).toEqual([estado.propuestas[1]]);
    expect(rechazo(r.estado, 1, propuestaPara(r.estado, 2))).toBe('jugadorEliminado');
    // El cupo del socio queda libre.
    expect(rechazo(r.estado, 2, propuestaPara(r.estado, 3))).toBeNull();
  });

  it('con 2 jugadores activos se disuelve todo y no se firma nada más', () => {
    let estado = conVecinos([['no-a'], ['no-b'], ['so-a']]);
    ({ estado } = firmar(estado, 0, 2));
    estado = proponer(estado, 0, 2, 'noAgresion');
    const r = hacer(estado, ataque);
    expect(tipos(r.eventos).slice(-3)).toEqual([
      'jugadorEliminado',
      'pactoTerminado',
      'propuestaCaducada',
    ]);
    expect(r.estado).toMatchObject({ fase: 'enCurso', pactos: [], propuestas: [] });
    expect(rechazo(r.estado, 0, propuestaPara(r.estado, 2))).toBe('pactosNoDisponibles');
  });

  it('también cuando la eliminación viene de una revuelta', () => {
    const inicial = con(reparto(4, [['no-a'], ['ne-a'], ['so-a']]), {
      'ne-a': { lealtad: 5, tropas: 0 },
    });
    const r = terminar(firmar(inicial, 0, 1).estado);
    expect(tipos(r.eventos)).toContain('pactoTerminado');
    expect(r.estado.pactos).toEqual([]);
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

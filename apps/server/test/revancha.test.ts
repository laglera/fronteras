import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { CIERRE_AL_SALIR, LIMITES, type Accion } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECARGA_MS } from '../src/partida';
import {
  alarmaDe,
  avanzarHastaAlarma,
  Cliente,
  crearSala,
  estadoGuardado,
  nuevoId,
  objeto,
  partidaConBots,
  partidaEmpezada,
  partidaGuardada,
  reforzar,
  terminar,
} from './ayudas';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Con el motor falso, cualquier ataque gana la partida. */
const ganar: Accion = { tipo: 'atacar', origen: 'groenlandia', destino: 'siberia', tropas: 1 };

const pedir = (c: Cliente, partida = c.partida) => c.enviar({ t: 'revancha', partida });

/** Espera la primera vista de la partida número `n` de la sala. */
const empezada = (c: Cliente, n: number) => c.recibir('vista', (m) => m.partida === n);

async function acabar(clientes: readonly Cliente[]) {
  clientes[0]!.actuar(ganar);
  for (const c of clientes) await c.recibir('vista', (m) => m.vista.fase === 'terminada');
}

/** Una partida ya terminada, con todos mirando el final. */
async function terminada(personas: number) {
  const { codigo, clientes } = await partidaEmpezada(personas);
  await acabar(clientes);
  return { codigo, clientes };
}

const pasanMs = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('revancha', () => {
  it('empieza en cuanto aceptan todos, y se ve quién ha aceptado', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const { version } = ana;
    pedir(ana);
    const { revancha } = await blas.recibir('sala', (s) => s.revancha !== null);
    expect(revancha).toEqual({
      aceptan: ['j1'],
      limiteMs: Date.now() + LIMITES.esperaRevanchaMs,
    });
    pedir(blas);
    for (const c of clientes) {
      const nueva = await empezada(c, 2);
      expect(nueva.version).toBeGreaterThan(version);
      expect(nueva.vista).toMatchObject({ fase: 'enCurso', ronda: 1, resultado: null, pactos: [] });
    }
    const { participantes } = blas.recibidos('sala').at(-1)!;
    expect(participantes.map((p) => [p.id, p.apodo, p.esBot])).toEqual([
      ['j1', 'Persona 1', false],
      ['j2', 'Persona 2', false],
    ]);
    expect(blas.recibidos('sala').at(-1)!.revancha).toBeNull();
    // Se juega de verdad, y el temporizador es ya el del turno.
    await ana.confirmar(ana.actuar(reforzar()));
    expect(await alarmaDe(codigo)).toBe((await partidaGuardada(codigo)).finTurnoMs);
  });

  it('a los 30 segundos de la primera empieza con quien haya aceptado', async () => {
    const { codigo, clientes } = await terminada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    pedir(ana);
    await blas.recibir('sala', (s) => s.revancha !== null);
    pasanMs(10_000);
    pedir(blas);
    await blas.recibir('sala', (s) => s.revancha?.aceptan.length === 2);
    expect(await avanzarHastaAlarma(codigo)).toBe(Date.now());
    const { vista } = await empezada(ana, 2);
    // Los mismos puestos: el de Cloe lo ocupa otro bot.
    expect(vista.jugadores.map((j) => [j.id, j.esBot])).toEqual([
      ['j1', false],
      ['j2', false],
      ['j4', true],
      ['j3', true],
    ]);
    expect(new Set(vista.jugadores.map((j) => j.apodo)).size).toBe(4);

    expect((await cloe.recibir('error')).codigo).toBe('partidaEmpezada');
    expect(await cloe.cierre).toBe(1008);
    const tarde = await Cliente.conectar(codigo);
    tarde.enviar({ t: 'unirse', apodo: 'Cloe', token: cloe.token });
    expect(await tarde.recibir('error')).toMatchObject({
      codigo: 'partidaEmpezada',
      mensaje: 'La partida ya ha empezado.',
    });
  });

  it('quien dice que se va no hace esperar a los demás', async () => {
    const { clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    pedir(blas);
    // Se va quien creó la sala.
    ana.cerrar(CIERRE_AL_SALIR);
    const { vista } = await empezada(blas, 2);
    // Eran dos y siguen siendo dos.
    expect(vista.jugadores.map((j) => [j.id, j.esBot]).sort()).toEqual([
      ['j1', true],
      ['j2', false],
    ]);
    expect(blas.recibidos('sala').at(-1)!.anfitrion).toBe('j2');
  });

  it('quien había aceptado y se va deja de contar', async () => {
    const { codigo, clientes } = await terminada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    pedir(ana);
    await blas.recibir('sala', (s) => s.revancha !== null);
    ana.cerrar(CIERRE_AL_SALIR);
    await blas.recibir('sala', (s) => s.revancha === null && !s.participantes[0]!.conectado);
    // Si vuelve a tiempo, puede contestar otra vez.
    const vuelta = await Cliente.unir(codigo, 'Persona 1', ana.token);
    for (const c of [blas, cloe]) pedir(c);
    await cloe.recibir('sala', (s) => s.revancha?.aceptan.length === 2);
    pedir(vuelta, 1);
    expect((await empezada(vuelta, 2)).vista.jugadores.filter((j) => j.esBot)).toHaveLength(1);
  });

  it('si solo queda una persona, juega contra bots', async () => {
    const { clientes } = await terminada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    for (const c of [blas, cloe]) {
      c.cerrar(CIERRE_AL_SALIR);
      await c.cierre;
    }
    pedir(ana);
    const { vista } = await empezada(ana, 2);
    expect(vista.jugadores.filter((j) => j.esBot)).toHaveLength(3);
  });

  it('los bots aceptan siempre', async () => {
    const { ana } = await partidaConBots(3);
    await acabar([ana]);
    pedir(ana);
    expect((await empezada(ana, 2)).vista.jugadores).toHaveLength(4);
  });

  it('recargar mientras se espera no deja fuera a nadie', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    pedir(ana);
    await blas.recibir('sala', (s) => s.revancha !== null);

    // Recarga quien aún no ha contestado: se le espera un poco.
    blas.cerrar();
    await ana.recibir('sala', (s) => !s.participantes[1]!.conectado);
    expect(await alarmaDe(codigo)).toBe(Date.now() + RECARGA_MS);
    pasanMs(RECARGA_MS - 1);
    const blas2 = await Cliente.unir(codigo, 'Persona 2', blas.token);
    expect((await blas2.recibir('sala')).revancha?.aceptan).toEqual(['j1']);
    expect((await blas2.recibir('vista')).vista.fase).toBe('terminada');

    // Recarga quien ya había aceptado: su respuesta sigue valiendo.
    ana.cerrar();
    await blas2.recibir('sala', (s) => !s.participantes[0]!.conectado);
    const ana2 = await Cliente.unir(codigo, 'Persona 1', ana.token);
    expect((await ana2.recibir('sala')).revancha?.aceptan).toEqual(['j1']);
    pedir(blas2, 1);
    expect((await empezada(ana2, 2)).vista.jugadores.every((j) => !j.esBot)).toBe(true);
  });

  it('quien pierde la conexión y no vuelve deja de contar enseguida', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    pedir(ana);
    blas.cerrar();
    await ana.recibir('sala', (s) => s.revancha !== null && !s.participantes[1]!.conectado);
    const desde = Date.now();
    expect(await avanzarHastaAlarma(codigo)).toBe(desde + RECARGA_MS);
    await empezada(ana, 2);
  });

  it('si no queda nadie de quienes la han pedido, no empieza', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    pedir(ana);
    await blas.recibir('sala', (s) => s.revancha !== null);
    ana.cerrar();
    await blas.recibir('sala', (s) => !s.participantes[0]!.conectado);
    await avanzarHastaAlarma(codigo);
    expect((await blas.recibir('sala')).revancha).toBeNull();
    expect((await estadoGuardado(codigo)).fase).toBe('terminada');
    // Se puede volver a pedir.
    pedir(blas);
    pasanMs(RECARGA_MS);
    await empezada(blas, 2);
  });

  it('un doble clic o dos pestañas cuentan una vez', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const otra = await Cliente.unir(codigo, 'Persona 1', ana.token);
    await otra.recibir('vista');
    for (const c of [ana, ana, otra]) pedir(c);
    await otra.recibir('sala', (s) => s.revancha !== null);
    // Cerrar una de las dos no es irse.
    otra.cerrar(CIERRE_AL_SALIR);
    await otra.cierre;
    pedir(blas);
    pedir(blas);
    await empezada(ana, 2);
    expect(await blas.hastaAhora().then((m) => m.filter((x) => x.t === 'error'))).toEqual([]);
    expect((await partidaGuardada(codigo)).version).toBe(ana.version);
    expect(ana.recibidos('vista').filter((v) => v.vista.fase === 'enCurso').at(-1)!.partida).toBe(2);
  });

  it('las órdenes de la partida anterior no tocan la nueva', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const vieja = ana.version;
    blas.negociar({ tipo: 'proponer', para: 'j1' });
    await ana.recibir('eventos', (m) => m.eventos[0]?.tipo === 'pactoPropuesto');
    await acabar(clientes);
    pedir(ana);
    pedir(blas);
    await empezada(ana, 2);
    await empezada(blas, 2);
    // En la nueva hay otra propuesta con el mismo identificador que la de antes.
    blas.negociar({ tipo: 'proponer', para: 'j1' });
    await ana.recibir('eventos', (m) => m.eventos[0]?.tipo === 'pactoPropuesto');
    const antes = await partidaGuardada(codigo);

    ana.actuar(terminar, vieja);
    expect((await ana.recibir('error')).codigo).toBe('versionAntigua');
    ana.negociar({ tipo: 'responder', propuestaId: 'p1', aceptar: true }, nuevoId(), 1);
    expect((await ana.recibir('error')).codigo).toBe('versionAntigua');
    ana.enviar({ t: 'mensajeRapido', partida: 1, tipo: 'gracias' });
    expect((await ana.recibir('error')).codigo).toBe('versionAntigua');
    pedir(ana, 1);
    await ana.hastaAhora();
    expect(await partidaGuardada(codigo)).toEqual(antes);
  });

  it('una respuesta de la partida anterior no acepta la revancha siguiente', async () => {
    const { clientes } = await terminada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    for (const c of clientes) pedir(c);
    for (const c of clientes) await empezada(c, 2);
    await acabar(clientes);
    pedir(ana, 1);
    expect((await ana.hastaAhora()).filter((m) => m.t === 'sala' && m.revancha)).toEqual([]);
    pedir(blas);
    expect((await ana.recibir('sala', (s) => s.revancha !== null)).revancha?.aceptan).toEqual(['j2']);
  });

  it('se pueden jugar varias seguidas', async () => {
    const { clientes } = await terminada(2);
    for (let n = 2; n <= 5; n++) {
      for (const c of clientes) pedir(c);
      for (const c of clientes) await empezada(c, n);
      await acabar(clientes);
    }
  });

  it('un reinicio del servidor durante la espera no la pierde', async () => {
    const { codigo, clientes } = await terminada(2);
    const [ana] = clientes as [Cliente, Cliente];
    pedir(ana);
    await ana.recibir('sala', (s) => s.revancha !== null);
    await evictDurableObject(objeto(codigo), { webSockets: 'hibernate' });
    await avanzarHastaAlarma(codigo);
    expect((await empezada(ana, 2)).vista.jugadores.filter((j) => j.esBot)).toHaveLength(1);
  });

  it('nadie empieza con turnos perdidos de la anterior', async () => {
    const { codigo, clientes } = await terminada(2);
    await runInDurableObject(objeto(codigo), (_, { storage }) => {
      storage.sql.exec('UPDATE jugadores SET sustituido = 1, turnos_sin_actuar = 1');
    });
    for (const c of clientes) pedir(c);
    await empezada(clientes[0]!, 2);
    expect(clientes[0]!.recibidos('sala').at(-1)!.participantes.some((p) => p.sustituidoPorBot)).toBe(
      false,
    );
  });

  it('no se puede pedir antes de terminar', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    pedir(ana, 0);
    ana.enviar({ t: 'anadirBot' });
    ana.enviar({ t: 'empezar' });
    await ana.recibir('vista');
    pedir(ana);
    expect((await ana.hastaAhora()).filter((m) => m.t === 'sala' && m.revancha)).toEqual([]);
  });
});

import {
  abortAllDurableObjects,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { BALANCE, LATIDO, LIMITES } from '@fronteras/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Cliente,
  crearSala,
  estadoGuardado,
  objeto,
  partidaEmpezada,
  reforzar,
  terminar,
} from './ayudas';
import { AJENO, DETALLE_INTERNO } from './motorFalso';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const pasanMs = (ms: number) => vi.setSystemTime(Date.now() + ms);
const DURACION = BALANCE.turno.duracionMs;

describe('turnos', () => {
  it('dos personas completan un turno cada una', async () => {
    const { clientes, vista } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    expect(vista.vista.turno).toEqual({ jugadorId: 'j1', numero: 1 });
    expect(vista.finTurnoMs! - vista.ahoraMs).toBeGreaterThan(DURACION - 5_000);

    const id = ana.actuar(reforzar(2));
    expect(await ana.siguiente()).toMatchObject({ t: 'eventos', version: vista.version + 1 });
    expect(await ana.siguiente()).toMatchObject({ t: 'vista', idAccion: id });
    const ajena = await blas.recibir('vista');
    expect(ajena).not.toHaveProperty('idAccion');
    expect(ajena.vista.territorios['groenlandia'].tropas).toBe(3);
    // Las acciones normales no alargan el turno.
    expect(ajena.finTurnoMs).toBe(vista.finTurnoMs);

    ana.actuar(terminar);
    expect((await blas.recibir('vista')).vista.turno).toEqual({ jugadorId: 'j2', numero: 2 });
    blas.actuar(terminar);
    const final = await ana.recibir('vista', (v) => v.vista.turno.numero === 3);
    expect(final.vista).toMatchObject({ ronda: 2, turno: { jugadorId: 'j1' } });
  });

  it('dos pestañas del mismo jugador reciben las vistas y pueden jugar', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const otra = await Cliente.unir(codigo, 'Ana', clientes[0]!.token);
    await otra.recibir('vista');
    otra.actuar(reforzar());
    const vistas = await Promise.all([otra.recibir('vista'), clientes[0]!.recibir('vista')]);
    for (const v of vistas) expect(v.vista.territorios['groenlandia'].tropas).toBe(2);
  });

  it('al terminar la partida avisa y no hay más turnos', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    ana.actuar({ tipo: 'atacar', origen: 'alaska-y-canada-oeste', destino: 'rusia', tropas: 1 });
    await blas.recibir('sala', (s) => s.fase === 'terminada');
    expect(await blas.recibir('vista')).toMatchObject({
      finTurnoMs: null,
      vista: { fase: 'terminada', resultado: { ganador: 'j1' } },
    });
    await runDurableObjectAlarm(objeto(codigo));
    expect(await blas.hastaAhora()).toEqual([]);
    const vuelta = await Cliente.unir(codigo, 'Blas', blas.token);
    expect((await vuelta.recibir('vista')).vista.fase).toBe('terminada');
  });
});

describe('acciones rechazadas', () => {
  it('fuera de turno, no válidas para el motor y antes de empezar', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const antes = await estadoGuardado(codigo);
    const id = blas.actuar(terminar);
    expect(await blas.recibir('error')).toMatchObject({ codigo: 'noEsTuTurno', idAccion: id });
    ana.actuar({ tipo: 'reforzar', territorio: AJENO, tropas: 1 });
    expect((await ana.recibir('error')).codigo).toBe('territorioAjeno');
    expect(await estadoGuardado(codigo)).toEqual(antes);

    const sola = await Cliente.unir(await crearSala(), 'Sola');
    sola.actuar(terminar, 0);
    expect((await sola.recibir('error')).codigo).toBe('partidaNoEmpezada');
  });

  it('repetidas: no se aplican otra vez, ni después de un reinicio', async () => {
    const { codigo, clientes, vista } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    const id = ana.actuar(reforzar());
    const primera = await ana.recibir('vista');
    ana.actuar(reforzar(), vista.version, id);
    expect(await ana.siguiente()).toMatchObject({
      t: 'vista',
      idAccion: id,
      version: primera.version,
    });

    await evictDurableObject(objeto(codigo), { webSockets: 'close' });
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    await vuelta.recibir('vista');
    vuelta.actuar(reforzar(), vista.version, id);
    const repetida = await vuelta.recibir('vista');
    expect(repetida.idAccion).toBe(id);
    expect(repetida.vista.territorios['groenlandia'].tropas).toBe(2);

    // Los ids son de cada jugador: nadie puede gastar los de otra persona.
    const blas2 = await Cliente.unir(codigo, 'Blas', blas.token);
    await blas2.recibir('vista');
    blas2.actuar(terminar, blas2.version, id);
    expect((await blas2.recibir('error')).codigo).toBe('noEsTuTurno');
  });

  it('antiguas: error y vista actual', async () => {
    const { clientes, vista } = await partidaEmpezada(2);
    const ana = clientes[0]!;
    ana.actuar(reforzar());
    const actual = await ana.recibir('vista');
    const id = ana.actuar(reforzar(), vista.version);
    expect(await ana.siguiente()).toMatchObject({ codigo: 'versionAntigua', idAccion: id });
    const respuesta = await ana.siguiente();
    expect(respuesta).toMatchObject({ t: 'vista', version: actual.version, vista: actual.vista });
    expect(respuesta).not.toHaveProperty('idAccion');
  });

  it('mal formadas o demasiado grandes', async () => {
    const { codigo, clientes } = await partidaEmpezada(2);
    const ana = clientes[0]!;
    const antes = await estadoGuardado(codigo);
    const base = { t: 'accion', idAccion: 'accion-mala', versionEstado: ana.version };
    const malos = [
      'hola',
      'null',
      '[]',
      JSON.stringify({ t: 'otro' }),
      JSON.stringify({ ...base, accion: { ...reforzar(), tropas: -1 } }),
      JSON.stringify({ ...base, accion: reforzar(), jugadorId: 'j2' }),
      new TextEncoder().encode(JSON.stringify({ ...base, accion: reforzar() })).buffer,
    ];
    for (const malo of malos) {
      ana.enviarTexto(malo);
      const error = await ana.recibir('error');
      expect(error.codigo).toBe('mensajeInvalido');
      if (typeof malo === 'string' && malo.includes('accion-mala')) {
        expect(error.idAccion).toBe('accion-mala');
      }
    }
    // El límite es de bytes, no de caracteres.
    for (const relleno of ['x'.repeat(LIMITES.bytesPorMensaje), 'ñ'.repeat(1_100)]) {
      ana.enviarTexto(JSON.stringify({ ...base, accion: reforzar(), relleno }));
      expect((await ana.recibir('error')).codigo).toBe('mensajeDemasiadoGrande');
    }
    expect(await estadoGuardado(codigo)).toEqual(antes);
  });

  it('demasiado frecuentes: avisa, se recupera al rato y corta si se insiste', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { codigo, clientes } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    pasanMs(LIMITES.ventanaMensajesMs);
    for (let i = 0; i < LIMITES.mensajesPorVentana; i++) blas.enviarTexto('x');
    for (let i = 0; i < LIMITES.mensajesPorVentana; i++) {
      expect((await blas.recibir('error')).codigo).toBe('mensajeInvalido');
    }
    blas.negociar({ tipo: 'proponer', para: 'j1' });
    expect((await blas.recibir('error')).codigo).toBe('demasiadosMensajes');
    expect((await estadoGuardado(codigo)).propuestas).toEqual([]);
    // El límite es de cada conexión.
    ana.actuar(reforzar());
    await ana.recibir('vista');

    pasanMs(LIMITES.ventanaMensajesMs);
    blas.negociar({ tipo: 'proponer', para: 'j1' });
    await blas.recibir('vista', (v) => v.vista.propuestas.length === 1);

    for (let i = 0; i < LIMITES.mensajesPorVentana * 2; i++) blas.enviarTexto('x');
    expect(await blas.cierre).toBe(1008);
    await ana.recibir('sala', (s) => s.participantes[1]?.conectado === false);
  });

  it('un fallo interno no cuenta nada al cliente ni deja tokens en el registro', async () => {
    const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { codigo, clientes } = await partidaEmpezada(2);
    const ana = clientes[0]!;
    const antes = await estadoGuardado(codigo);
    const id = ana.actuar({ tipo: 'mover', origen: 'groenlandia', destino: 'canada-este', tropas: 1 });
    expect(await ana.recibir('error')).toMatchObject({ codigo: 'errorInterno', idAccion: id });
    expect(ana.textos.join()).not.toContain(DETALLE_INTERNO);
    expect(await estadoGuardado(codigo)).toEqual(antes);
    expect(registro).toHaveBeenCalledOnce();
    for (const { token } of clientes) expect(registro.mock.calls.join()).not.toContain(token);
    ana.actuar(terminar);
    await ana.recibir('vista');
  });
});

describe('reinicio y temporizador', () => {
  it('la partida sobrevive a un reinicio con la misma hora límite', async () => {
    const { codigo, clientes, vista } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    ana.actuar(reforzar(5));
    await blas.recibir('vista');
    await abortAllDurableObjects();

    const vuelta = await Cliente.unir(codigo, 'Blas', blas.token);
    expect(vuelta.jugadorId).toBe('j2');
    const recuperada = await vuelta.recibir('vista');
    expect(recuperada.finTurnoMs).toBe(vista.finTurnoMs);
    expect(recuperada.version).toBe(vista.version + 1);
    expect(recuperada.vista.territorios['groenlandia'].tropas).toBe(6);
    const alarma = await runInDurableObject(objeto(codigo), (_, { storage }) => storage.getAlarm());
    expect(alarma).toBe(vista.finTurnoMs);
  });

  it('tras hibernar, las mismas conexiones siguen jugando', async () => {
    const { codigo, clientes, vista } = await partidaEmpezada(2);
    const [ana, blas] = clientes as [Cliente, Cliente];
    await evictDurableObject(objeto(codigo));
    ana.enviarTexto(LATIDO.ping);
    expect(await ana.siguienteTexto()).toBe(LATIDO.pong);
    ana.actuar(reforzar());
    expect((await blas.recibir('vista')).finTurnoMs).toBe(vista.finTurnoMs);
  });

  it('la alarma termina el turno, y repetirla no salta a nadie', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { codigo, clientes, vista } = await partidaEmpezada(3);
    const blas = clientes[1]!;
    pasanMs(DURACION);
    expect(await runDurableObjectAlarm(objeto(codigo))).toBe(true);
    const segundo = await blas.recibir('vista');
    expect(segundo).toMatchObject({
      version: vista.version + 1,
      finTurnoMs: Date.now() + DURACION,
      vista: { turno: { jugadorId: 'j2', numero: 2 } },
    });

    expect(await runDurableObjectAlarm(objeto(codigo))).toBe(true);
    await runInDurableObject(objeto(codigo), (partida) => partida.alarm!());
    expect((await estadoGuardado(codigo)).turno).toEqual({ jugadorId: 'j2', numero: 2 });
    expect(await blas.hastaAhora()).toEqual([]);
    const alarma = await runInDurableObject(objeto(codigo), (_, { storage }) => storage.getAlarm());
    expect(alarma).toBe(segundo.finTurnoMs);
  });

  it('la alarma salta sola a la hora límite', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    pasanMs(300 - DURACION);
    const { clientes, vista } = await partidaEmpezada(2);
    vi.useRealTimers();
    const siguiente = await clientes[1]!.recibir('vista');
    expect(siguiente.vista.turno).toEqual({ jugadorId: 'j2', numero: 2 });
    expect(siguiente.ahoraMs).toBeGreaterThanOrEqual(vista.finTurnoMs!);
  });

  it('una alarma muy tardía termina un solo turno y da el tiempo completo al siguiente', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { codigo, clientes } = await partidaEmpezada(3);
    pasanMs(DURACION * 5);
    await runDurableObjectAlarm(objeto(codigo));
    expect(await clientes[0]!.recibir('vista')).toMatchObject({
      finTurnoMs: Date.now() + DURACION,
      vista: { turno: { jugadorId: 'j2', numero: 2 } },
    });
  });

  it('no se puede jugar pasada la hora aunque la alarma no haya llegado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { clientes } = await partidaEmpezada(2);
    const ana = clientes[0]!;
    pasanMs(DURACION);
    ana.actuar(reforzar());
    expect((await ana.recibir('vista')).vista.turno.jugadorId).toBe('j2');
    expect((await ana.recibir('error')).codigo).toBe('versionAntigua');
  });
});

describe('diplomacia y privacidad', () => {
  it('una propuesta solo la ven sus dos partes y no invalida la acción en curso', async () => {
    const { codigo, clientes, vista } = await partidaEmpezada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    // Fuera de su turno.
    const id = blas.negociar({ tipo: 'proponer', para: 'j3' });
    expect(await blas.recibir('vista')).toMatchObject({ version: vista.version, idAccion: id });
    const { propuestas } = (await cloe.recibir('vista')).vista;
    expect(propuestas).toHaveLength(1);
    expect(await ana.hastaAhora()).toEqual([]);

    blas.negociar({ tipo: 'proponer', para: 'j3' }, id);
    expect(await blas.siguiente()).toMatchObject({ t: 'vista', idAccion: id });
    expect((await estadoGuardado(codigo)).propuestas).toHaveLength(1);

    ana.actuar(reforzar(), vista.version);
    expect((await ana.recibir('vista')).vista.propuestas).toEqual([]);

    // Responder a una propuesta ajena no funciona; aceptarla sube la versión para todos.
    const respuesta = { tipo: 'responder', propuestaId: propuestas[0]!.id, aceptar: true } as const;
    ana.negociar(respuesta);
    expect((await ana.recibir('error')).codigo).toBe('propuestaDesconocida');
    cloe.negociar(respuesta);
    expect(await ana.recibir('vista')).toMatchObject({
      version: vista.version + 2,
      vista: { pactos: [{ jugadores: ['j2', 'j3'] }] },
    });
  });

  it('los mensajes rápidos llegan a todos y llevan el autor real', async () => {
    const { clientes } = await partidaEmpezada(3);
    const [ana, blas] = clientes as [Cliente, Cliente];
    blas.enviar({ t: 'mensajeRapido', partida: 1, tipo: 'cuidado', destino: 'j3' });
    expect((await ana.recibir('eventos')).eventos).toEqual([
      { tipo: 'mensajeRapido', de: 'j2', mensaje: 'cuidado', destino: 'j3' },
    ]);
    blas.enviar({ t: 'mensajeRapido', partida: 1, tipo: 'cuidado' });
    expect((await blas.recibir('error')).codigo).toBe('mensajeInvalido');
    const { clientes: dos } = await partidaEmpezada(2);
    dos[0]!.enviar({ t: 'mensajeRapido', partida: 1, tipo: 'gracias', destino: 'j3' });
    expect((await dos[0]!.recibir('error')).codigo).toBe('jugadorDesconocido');
  });

  it('nadie recibe la semilla, tokens ajenos ni propuestas ajenas', async () => {
    const { codigo, clientes } = await partidaEmpezada(3);
    const [ana, blas, cloe] = clientes as [Cliente, Cliente, Cliente];
    blas.negociar({ tipo: 'proponer', para: 'j3' });
    await cloe.recibir('vista');
    ana.actuar(reforzar());
    await blas.recibir('vista', (v) => v.vista.territorios['groenlandia'].tropas === 2);
    await ana.recibir('vista');
    ana.actuar(terminar);
    await Promise.all(clientes.map((c) => c.recibir('vista', (v) => v.vista.turno.numero === 2)));
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    vuelta.actuar(reforzar(), 0);
    await vuelta.recibir('error');
    // `hastaAhora` pasa por el esquema estricto lo que quede sin leer.
    await Promise.all([...clientes, vuelta].map((c) => c.hastaAhora()));

    const { semilla } = await estadoGuardado(codigo);
    for (const cliente of [...clientes, vuelta]) {
      const todo = cliente.textos.join('\n');
      expect(todo).not.toContain('semilla');
      expect(todo).not.toMatch(new RegExp(`\\b${semilla}\\b`));
      for (const { token, jugadorId } of clientes) {
        if (jugadorId !== cliente.jugadorId) expect(todo).not.toContain(token);
      }
    }
    for (const cliente of [ana, vuelta]) {
      expect(cliente.textos.join('\n')).not.toMatch(/pactoPropuesto|alianza-|"propuestas":\[\{/);
    }
  });
});

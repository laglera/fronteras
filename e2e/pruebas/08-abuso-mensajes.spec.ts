import { LIMITES, TERRITORIO_IDS, VECINOS, type Accion, type TerritorioId } from '@fronteras/shared';
import { expect, test } from '@playwright/test';
import { comprobarPrivacidad } from '../ayudas/buzon';
import { Conexion, crearSala, nuevoId } from '../ayudas/conexion';
import { fronterasAbiertas, misTerritorios } from '../ayudas/conquistas';

const terminar: Accion = { tipo: 'terminarTurno' };

/** Tres personas sin página y un bot. */
async function partida() {
  const codigo = await crearSala();
  const jugadores: Conexion[] = [];
  for (const nombre of ['Ana', 'Leo', 'Eva']) jugadores.push(await Conexion.entrar(nombre, codigo));
  jugadores[0]!.enviar({ t: 'empezar' });
  for (const j of jugadores) await j.esperar('el comienzo', () => j.vistaActual !== null);
  return { codigo, jugadores };
}

/** El que tiene el turno, cuando le toca a una persona, y los demás. */
async function turno(jugadores: readonly Conexion[]) {
  const [primero] = jugadores as [Conexion];
  await primero.esperar(
    'el turno de una persona',
    () => !primero.vista.jugadores.find((j) => j.id === primero.vista.turno.jugadorId)!.esBot,
    70_000,
  );
  const activo = jugadores.find((j) => j.jugadorId === primero.vista.turno.jugadorId)!;
  for (const j of jugadores) {
    await j.esperar('la misma versión', () => j.version >= primero.version);
  }
  return { activo, otros: jugadores.filter((j) => j !== activo) as [Conexion, Conexion] };
}

/** Pasa la primera ronda, en la que nadie puede atacar. */
async function hastaLaSegundaRonda(jugadores: readonly Conexion[]) {
  for (;;) {
    const ahora = await turno(jugadores);
    const { activo } = ahora;
    if (activo.vista.ronda > 1) return ahora;
    const { numero } = activo.vista.turno;
    activo.accion(terminar);
    for (const j of jugadores) await j.esperar('el turno siguiente', () => j.vista.turno.numero > numero);
  }
}

const propio = (j: Conexion): TerritorioId => misTerritorios(j.vista)[0]!;

test('el servidor rechaza órdenes manipuladas sin cambiar la partida', async () => {
  const { codigo, jugadores } = await partida();
  await test.step('nadie ataca en la primera ronda', async () => {
    const { activo } = await turno(jugadores);
    const [ataque] = fronterasAbiertas(activo.vista);
    const { origen, destino, coste } = ataque!;
    expect(
      await activo.rechazo(() => activo.accion({ tipo: 'atacar', origen, destino, tropas: coste })),
    ).toBe('rondaSinAtaques');
  });
  const { activo, otros } = await hastaLaSegundaRonda(jugadores);
  const antes = activo.vista;
  const { version } = activo;
  const mio = propio(activo);
  const ajeno = propio(otros[0]);

  await test.step('fuera de turno', async () => {
    for (const accion of [
      terminar,
      { tipo: 'reforzar', territorio: ajeno, tropas: 1 } as const,
    ]) {
      expect(await otros[0].rechazo(() => otros[0].accion(accion))).toBe('noEsTuTurno');
    }
  });

  await test.step('territorio ajeno, lejano o cantidades imposibles', async () => {
    const vecino = VECINOS[mio].find((t) => activo.vista.territorios[t].dueno === activo.jugadorId)!;
    const lejano = TERRITORIO_IDS.find(
      (t) => activo.vista.territorios[t].dueno !== activo.jugadorId && !VECINOS[mio].includes(t),
    )!;
    const { origen, destino } = fronterasAbiertas(activo.vista)[0]!;
    const frontera = { origen, destino };
    const casos: [Accion, string][] = [
      [{ tipo: 'reforzar', territorio: ajeno, tropas: 1 }, 'territorioAjeno'],
      [{ tipo: 'mover', origen: ajeno, destino: mio, tropas: 1 }, 'territorioAjeno'],
      [{ tipo: 'atacar', origen: ajeno, destino: mio, tropas: 1 }, 'territorioAjeno'],
      [{ tipo: 'atacar', origen: mio, destino: lejano, tropas: 1 }, 'noSonVecinos'],
      [{ tipo: 'atacar', origen: mio, destino: vecino, tropas: 1 }, 'territorioPropio'],
      [{ tipo: 'atacar', ...frontera, tropas: 1 }, 'tropasInsuficientes'],
      [{ tipo: 'atacar', ...frontera, tropas: 999 }, 'tropasInsuficientes'],
      [{ tipo: 'mover', origen: mio, destino: vecino, tropas: 999 }, 'tropasInsuficientes'],
      [{ tipo: 'reforzar', territorio: mio, tropas: 999 }, 'sinTropasNuevas'],
    ];
    for (const [accion, codigoError] of casos) {
      expect(await activo.rechazo(() => activo.accion(accion)), JSON.stringify(accion)).toBe(
        codigoError,
      );
    }
  });

  await test.step('versión antigua', async () => {
    for (const falsa of [version - 1, version + 1]) {
      const desde = activo.mensajes.length;
      expect(await activo.rechazo(() => activo.accion(terminar, { version: falsa }))).toBe(
        'versionAntigua',
      );
      // Llega también la situación actual, para poder corregir.
      expect((await activo.esperarMensaje('vista', desde)).version).toBe(version);
    }
  });

  await test.step('mensajes que no cumplen el contrato', async () => {
    const base = { t: 'accion', idAccion: nuevoId(), versionEstado: version };
    const textos = [
      '{"t":"accion",',
      'null',
      '[]',
      '"terminarTurno"',
      JSON.stringify({ ...base, accion: terminar, jugadorId: otros[0].jugadorId }),
      JSON.stringify({ ...base, accion: { tipo: 'reforzar', territorio: mio, tropas: -5 } }),
      JSON.stringify({ ...base, accion: { tipo: 'reforzar', territorio: mio, tropas: 1.5 } }),
      JSON.stringify({ ...base, accion: { tipo: 'reforzar', territorio: 'xx-z', tropas: 1 } }),
      JSON.stringify({ ...base, accion: { tipo: 'rendirse' } }),
      JSON.stringify({ t: 'vista', version: 99 }),
    ];
    // Con otra conexión del mismo jugador, para no agotar el límite de mensajes de la primera.
    const otra = await Conexion.entrar('Ana', codigo, [...activo.tokens][0]);
    for (const texto of textos) {
      expect(await otra.rechazo(() => otra.enviarTexto(texto)), texto).toBe('mensajeInvalido');
    }
    expect(await otra.rechazo(() => otra.enviarTexto(new Uint8Array([1, 2, 3])))).toBe(
      'mensajeInvalido',
    );
    expect(
      await otra.rechazo(() => otra.enviarTexto('x'.repeat(LIMITES.bytesPorMensaje + 1))),
    ).toBe('mensajeDemasiadoGrande');
    expect(await otra.rechazo(() => otra.enviar({ t: 'empezar' }))).toBe('partidaEmpezada');
    otra.cerrar();
  });

  expect(activo.version).toBe(version);
  expect(activo.vista).toEqual(antes);
  comprobarPrivacidad(jugadores);
  for (const j of jugadores) j.cerrar();
});

test('una orden repetida se aplica una sola vez', async () => {
  const { jugadores } = await partida();
  const { activo } = await turno(jugadores);
  const mio = propio(activo);
  const antes = activo.vista.territorios[mio];
  const { version } = activo;
  const desde = activo.mensajes.length;
  const id = nuevoId();
  // Tres veces seguidas sin esperar respuesta, y otra con la versión ya actualizada.
  for (let i = 0; i < 3; i++) {
    activo.accion({ tipo: 'reforzar', territorio: mio, tropas: 1 }, { id, version });
  }
  const respuestas = () =>
    activo.mensajes.slice(desde).filter((m) => m.t === 'vista' && m.idAccion === id).length;
  await activo.esperar('tres respuestas', () => respuestas() === 3);
  activo.accion({ tipo: 'reforzar', territorio: mio, tropas: 1 }, { id });
  await activo.esperar('la cuarta', () => respuestas() === 4);
  expect(activo.version).toBe(version + 1);
  expect(activo.vista.territorios[mio].tropas).toBe(antes.tropas + 1);
  expect(activo.eventos(desde).filter((e) => e.tipo === 'refuerzo')).toHaveLength(1);
  for (const j of jugadores) j.cerrar();
});

test('las propuestas y las alianzas ajenas no se ven ni se tocan', async () => {
  const { codigo, jugadores } = await partida();
  const [ana, leo, eva] = jugadores as [Conexion, Conexion, Conexion];
  await turno(jugadores);

  const desdeEva = eva.mensajes.length;
  const versionAntes = ana.version;
  ana.diplomacia({ tipo: 'proponer', para: leo.jugadorId! });
  await leo.esperar('la propuesta', () => leo.vista.propuestas.length > 0);
  const propuesta = leo.vista.propuestas.find((p) => p.de === ana.jugadorId)!;
  // Una respuesta de Eva demuestra que ya ha recibido todo lo anterior.
  expect(
    await eva.rechazo(() =>
      eva.diplomacia({ tipo: 'responder', propuestaId: propuesta.id, aceptar: true }),
    ),
  ).toBe('propuestaDesconocida');
  // Un bot puede haberle propuesto otra a ella.
  expect(eva.vista.propuestas.map((p) => p.id)).not.toContain(propuesta.id);
  expect(JSON.stringify(eva.mensajes.slice(desdeEva))).not.toContain(propuesta.id);
  expect(eva.version).toBe(versionAntes);
  // Tampoco puede aceptarla quien la ha enviado.
  expect(
    await ana.rechazo(() =>
      ana.diplomacia({ tipo: 'responder', propuestaId: propuesta.id, aceptar: true }),
    ),
  ).toBe('propuestaDesconocida');

  leo.diplomacia({ tipo: 'responder', propuestaId: propuesta.id, aceptar: true });
  const suyo = () => eva.vista.pactos.find((p) => p.jugadores.includes(ana.jugadorId!));
  await eva.esperar('la alianza, que es pública', () => suyo() !== undefined);
  for (const tipo of ['cancelar', 'traicionar'] as const) {
    expect(await eva.rechazo(() => eva.diplomacia({ tipo, pactoId: suyo()!.id }))).toBe(
      'pactoDesconocido',
    );
  }

  const intruso = await Conexion.abrir('Intruso', codigo);
  expect(await intruso.rechazo(() => intruso.accion(terminar, { version: 1 }))).toBe(
    'noEstasEnLaSala',
  );
  // Ni inventándose un token ni como alguien nuevo. Tras cada intento, la conexión se cierra.
  for (const token of ['a'.repeat(43), undefined]) {
    const otro = await Conexion.abrir('Intruso', codigo);
    expect(await otro.rechazo(() => otro.enviar({ t: 'unirse', apodo: 'Ana', token }))).toBe(
      'partidaEmpezada',
    );
    expect(otro.vistaActual).toBeNull();
  }
  expect(intruso.vistaActual).toBeNull();

  comprobarPrivacidad([...jugadores, intruso]);
  for (const j of jugadores) j.cerrar();
});

test('una avalancha de mensajes corta solo a quien la envía', async () => {
  const { jugadores } = await partida();
  const { activo, otros } = await turno(jugadores);
  const [pesado, tranquilo] = otros;
  for (let i = 0; i < LIMITES.mensajesPorVentana * 2 + 5; i++) pesado.accion(terminar);
  await expect.poll(() => pesado.cerrada).toBe(true);
  expect(pesado.errores().some((e) => e.codigo === 'demasiadosMensajes')).toBe(true);
  const desde = tranquilo.mensajes.length;
  activo.accion(terminar);
  await tranquilo.esperarMensaje('vista', desde);
  expect(tranquilo.cerrada).toBe(false);
  for (const j of jugadores) j.cerrar();
});

test('quien no es anfitrión no puede mandar en la sala', async () => {
  const codigo = await crearSala();
  const ana = await Conexion.entrar('Ana', codigo);
  const leo = await Conexion.entrar('Leo', codigo);
  for (const t of ['empezar', 'anadirBot'] as const) {
    expect(await leo.rechazo(() => leo.enviar({ t }))).toBe('noEresAnfitrion');
  }
  expect(await ana.rechazo(() => ana.accion(terminar, { version: 0 }))).toBe('partidaNoEmpezada');
  for (const j of [ana, leo]) j.cerrar();
});

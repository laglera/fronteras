import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { esquemaRespuestaError, LIMITES } from '@fronteras/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nuevoCodigo, nuevoToken } from '../src/azar';
import { RESERVA_SITIO_MS } from '../src/partida';
import { Cliente, crearSala, objeto, partidaEmpezada, pedir } from './ayudas';

afterEach(() => {
  vi.useRealTimers();
});

const pasanMs = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function rechazado(codigo: string, apodo = 'Intrusa') {
  const cliente = await Cliente.conectar(codigo);
  cliente.enviar({ t: 'unirse', apodo });
  return { error: await cliente.recibir('error'), cierre: await cliente.cierre };
}

describe('crear y encontrar una sala', () => {
  it('un código sin crear responde salaInexistente y no guarda nada', async () => {
    for (const codigo of [nuevoCodigo(), 'no-vale']) {
      const cliente = await Cliente.conectar(codigo);
      expect(await cliente.recibir('error')).toMatchObject({ codigo: 'salaInexistente' });
      expect(await cliente.cierre).toBe(1008);
    }
    const codigo = nuevoCodigo();
    await Cliente.conectar(codigo);
    const { tablas, alarma } = await runInDurableObject(objeto(codigo), async (_, { storage }) => ({
      tablas: storage.sql.exec(`SELECT name FROM sqlite_master WHERE name NOT LIKE '\\_cf%' ESCAPE '\\'`).toArray(),
      alarma: await storage.getAlarm(),
    }));
    expect(tablas).toEqual([]);
    expect(alarma).toBeNull();
  });

  it('no ocupa un código que ya existe', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    expect(await objeto(codigo).crear(codigo, 'privada')).toBe(false);
    expect((await Cliente.unir(codigo.toLowerCase(), 'Ana', ana.token)).jugadorId).toBe('j1');
  });

  it('responde con el formato de error a las rutas que no existen', async () => {
    const codigo = await crearSala();
    for (const [ruta, estado] of [
      ['/api/partidas', 404],
      ['/api/otra', 404],
      [`/api/partidas/${codigo}/ws`, 426],
      ['/api/cola/ws', 426],
    ] as const) {
      const respuesta = await pedir(ruta);
      expect(respuesta.status).toBe(estado);
      esquemaRespuestaError.parse(await respuesta.json());
    }
  });
});

describe('entrar en la sala', () => {
  it('da ids y tokens distintos, y el primero es el anfitrión', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    const blas = await Cliente.unir(codigo, 'Blas');
    expect([ana.jugadorId, blas.jugadorId]).toEqual(['j1', 'j2']);
    expect(ana.token).not.toBe(blas.token);
    expect(await ana.recibir('sala', (s) => s.participantes.length === 2)).toMatchObject({
      codigo,
      tipo: 'privada',
      fase: 'esperando',
      anfitrion: 'j1',
      participantes: [
        { id: 'j1', apodo: 'Ana', esBot: false, conectado: true },
        { id: 'j2', apodo: 'Blas', esBot: false, conectado: true },
      ],
    });
  });

  it('rechaza a la quinta persona', async () => {
    const codigo = await crearSala();
    const cuatro = [];
    for (const apodo of ['Ana', 'Blas', 'Cloe', 'Dani']) cuatro.push(await Cliente.unir(codigo, apodo));
    expect(await rechazado(codigo)).toMatchObject({ error: { codigo: 'salaLlena' }, cierre: 1008 });
    // Quien ya tenía sitio sí puede abrir otra pestaña.
    expect((await Cliente.unir(codigo, 'Dani', cuatro[3]!.token)).jugadorId).toBe('j4');
  });

  it('con la partida empezada solo entra quien tiene token', async () => {
    const { codigo } = await partidaEmpezada(2);
    expect((await rechazado(codigo)).error.codigo).toBe('partidaEmpezada');
    const cliente = await Cliente.conectar(codigo);
    cliente.enviar({ t: 'unirse', apodo: 'Ana', token: nuevoToken() });
    expect((await cliente.recibir('error')).codigo).toBe('partidaEmpezada');
  });

  it('una conexión no puede ocupar dos sitios ni dar órdenes sin unirse', async () => {
    const codigo = await crearSala();
    const suelta = await Cliente.conectar(codigo);
    suelta.enviar({ t: 'empezar' });
    expect((await suelta.recibir('error')).codigo).toBe('noEstasEnLaSala');
    const ana = await Cliente.unir(codigo, 'Ana');
    ana.enviar({ t: 'unirse', apodo: 'Otra' });
    expect((await ana.recibir('error')).codigo).toBe('mensajeInvalido');
    const blas = await Cliente.unir(codigo, 'Blas');
    expect((await blas.recibir('sala')).participantes).toHaveLength(2);
  });

  it('el token recupera el sitio antes de empezar, también tras un reinicio', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    const blas = await Cliente.unir(codigo, 'Blas');
    ana.cerrar();
    // Mientras falta la anfitriona, puede empezar otra persona conectada.
    expect(
      await blas.recibir('sala', (s) => !s.participantes[0]!.conectado),
    ).toMatchObject({ anfitrion: 'j2' });
    await evictDurableObject(objeto(codigo), { webSockets: 'close' });
    const vuelta = await Cliente.unir(codigo, 'Ana', ana.token);
    expect(vuelta.jugadorId).toBe('j1');
    expect(await vuelta.recibir('sala')).toMatchObject({ anfitrion: 'j1' });
  });

  it('cerrar una de dos pestañas no desconecta al jugador', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    const otra = await Cliente.unir(codigo, 'Ana', ana.token);
    otra.cerrar();
    await otra.cierre;
    const blas = await Cliente.unir(codigo, 'Blas');
    expect((await blas.recibir('sala')).participantes[0]).toMatchObject({ conectado: true });
  });

  it('guarda un rato el sitio de quien se va y luego lo cede si hace falta', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const codigo = await crearSala();
    const [ana, blas] = [await Cliente.unir(codigo, 'Ana'), await Cliente.unir(codigo, 'Blas')];
    for (const apodo of ['Cloe', 'Dani']) await Cliente.unir(codigo, apodo);
    blas.cerrar();
    await ana.recibir('sala', (s) => s.participantes[1]?.conectado === false);
    expect((await rechazado(codigo)).error.codigo).toBe('salaLlena');

    pasanMs(RESERVA_SITIO_MS);
    const eva = await Cliente.unir(codigo, 'Eva');
    expect(eva.jugadorId).toBe('j2');
    expect(eva.token).not.toBe(blas.token);
    const vuelta = await Cliente.conectar(codigo);
    vuelta.enviar({ t: 'unirse', apodo: 'Blas', token: blas.token });
    expect((await vuelta.recibir('error')).codigo).toBe('tokenInvalido');
  });
});

describe('empezar', () => {
  it('solo el anfitrión, con dos o más, y una sola vez', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    ana.enviar({ t: 'empezar' });
    expect((await ana.recibir('error')).codigo).toBe('faltanJugadores');
    const blas = await Cliente.unir(codigo, 'Blas');
    for (const t of ['empezar', 'anadirBot'] as const) {
      blas.enviar({ t });
      expect((await blas.recibir('error')).codigo).toBe('noEresAnfitrion');
    }
    ana.enviar({ t: 'empezar' });
    expect(await blas.recibir('sala', (s) => s.fase === 'enCurso')).toBeTruthy();
    expect((await blas.siguiente()).t).toBe('eventos');
    expect((await blas.siguiente()).t).toBe('vista');
    ana.enviar({ t: 'empezar' });
    expect((await ana.recibir('error')).codigo).toBe('partidaEmpezada');
  });

  it('no cuenta a quien se fue hace rato', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const codigo = await crearSala();
    const [ana, blas] = [await Cliente.unir(codigo, 'Ana'), await Cliente.unir(codigo, 'Blas')];
    blas.cerrar();
    await ana.recibir('sala', (s) => s.participantes[1]?.conectado === false);
    pasanMs(RESERVA_SITIO_MS);
    ana.enviar({ t: 'empezar' });
    expect((await ana.recibir('error')).codigo).toBe('faltanJugadores');
    await Cliente.unir(codigo, 'Cloe');
    ana.enviar({ t: 'empezar' });
    const { vista } = await ana.recibir('vista');
    expect(vista.jugadores.map((j) => j.apodo)).toEqual(['Ana', 'Cloe']);
  });

  it('añade bots hasta llenar la sala', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    for (let i = 0; i < 4; i++) ana.enviar({ t: 'anadirBot' });
    const { participantes } = await ana.recibir('sala', (s) => s.participantes.length === 4);
    expect(participantes.filter((p) => p.esBot && p.conectado)).toHaveLength(3);
    expect(new Set(participantes.map((p) => p.apodo)).size).toBe(4);
    for (const { apodo } of participantes) expect(apodo.length).toBeLessThanOrEqual(LIMITES.apodoMax);
    expect((await ana.recibir('error')).codigo).toBe('salaLlena');
  });

  it('quita bots, pero no personas, y su puesto queda libre', async () => {
    const codigo = await crearSala();
    const ana = await Cliente.unir(codigo, 'Ana');
    const blas = await Cliente.unir(codigo, 'Blas');
    for (let i = 0; i < 2; i++) ana.enviar({ t: 'anadirBot' });
    await blas.recibir('sala', (s) => s.participantes.length === 4);

    blas.enviar({ t: 'quitarBot', jugadorId: 'j3' });
    expect((await blas.recibir('error')).codigo).toBe('noEresAnfitrion');
    ana.enviar({ t: 'quitarBot', jugadorId: 'j2' });
    expect((await ana.recibir('error')).codigo).toBe('jugadorDesconocido');

    ana.enviar({ t: 'quitarBot', jugadorId: 'j3' });
    const { participantes } = await blas.recibir('sala', (s) => s.participantes.length === 3);
    expect(participantes.map((p) => p.id)).toEqual(['j1', 'j2', 'j4']);
    ana.enviar({ t: 'quitarBot', jugadorId: 'j3' });
    expect((await ana.recibir('error')).codigo).toBe('jugadorDesconocido');
    expect((await Cliente.unir(codigo, 'Cloe')).jugadorId).toBe('j3');

    ana.enviar({ t: 'empezar' });
    await ana.recibir('vista');
    ana.enviar({ t: 'quitarBot', jugadorId: 'j4' });
    expect((await ana.recibir('error')).codigo).toBe('partidaEmpezada');
  });

  it('con 3 participantes se completa con un bot; con 2 o 4 no se añade ninguno', async () => {
    for (const [personas, bots, total] of [
      [3, 0, 4],
      [2, 1, 4],
      [1, 2, 4],
      [1, 1, 2],
      [2, 0, 2],
      [1, 3, 4],
    ] as const) {
      const codigo = await crearSala();
      const ana = await Cliente.unir(codigo, 'Ana');
      for (let i = 1; i < personas; i++) await Cliente.unir(codigo, `Persona ${i}`);
      for (let i = 0; i < bots; i++) ana.enviar({ t: 'anadirBot' });
      ana.enviar({ t: 'empezar' });
      const sala = await ana.recibir('sala', (s) => s.fase === 'enCurso');
      expect(sala.participantes).toHaveLength(total);
      expect(sala.participantes.filter((p) => p.esBot)).toHaveLength(total - personas);
      const { vista } = await ana.recibir('vista');
      expect(vista.jugadores.map(({ id, apodo, esBot }) => ({ id, apodo, esBot }))).toEqual(
        sala.participantes.map(({ id, apodo, esBot }) => ({ id, apodo, esBot })),
      );
    }
  });
});

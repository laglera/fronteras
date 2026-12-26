import { CIERRE_AL_SALIR, esquemaMensajeCliente, type MensajeServidor } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { motor } from '@fronteras/engine';
import { ESCENARIOS } from '../src/demo/escenarios';
import { leerToken } from '../src/red/almacen';
import { ClienteWebSocket, TIEMPOS } from '../src/red/cliente';
import { CODIGO, SocketFalso, TOKEN } from './ayudas';

const vista = motor.vistaPara(ESCENARIOS.miTurno.partida, 'j1');
const mensajeVista = (version: number, idAccion?: string): MensajeServidor => ({
  t: 'vista',
  partida: 1,
  version,
  vista,
  finTurnoMs: Date.now() + 60_000,
  ahoraMs: Date.now(),
  ...(idAccion && { idAccion }),
});
const terminar = { tipo: 'terminarTurno' } as const;
const reforzar = { tipo: 'reforzar', territorio: 'rusia', tropas: 2 } as const;
const atacar = { tipo: 'atacar', origen: 'ucrania-y-balcanes', destino: 'canada-este', tropas: 5 } as const;

let cliente: ClienteWebSocket;
const crear = () =>
  new ClienteWebSocket({
    codigo: CODIGO,
    apodo: 'Ana',
    crearSocket: (url) => new SocketFalso(url),
  });

beforeEach(() => {
  vi.useFakeTimers();
  SocketFalso.todos = [];
  cliente = crear();
  cliente.iniciar();
});
afterEach(() => {
  cliente.detener();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const idEnviado = () => {
  const m = SocketFalso.ultimo.enviados.at(-1);
  return m && 'idAccion' in m ? m.idAccion : '';
};

describe('entrada', () => {
  it('se une sin token, lo guarda y no lo pone en la dirección ni en la consola', () => {
    const consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m),
    );
    SocketFalso.ultimo.entrar();
    expect(SocketFalso.ultimo.enviados).toEqual([{ t: 'unirse', apodo: 'Ana' }]);
    expect(leerToken(CODIGO)).toBe(TOKEN);
    expect(cliente.estado()).toMatchObject({ conexion: 'conectado', jugadorId: 'j1' });

    SocketFalso.ultimo.caer();
    vi.advanceTimersByTime(TIEMPOS.esperaMaximaMs);
    expect(SocketFalso.todos.map((s) => s.url).join()).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
    for (const espia of consola) expect(espia).not.toHaveBeenCalled();
  });

  it('nota al momento que no hay red y vuelve a entrar cuando la hay', () => {
    SocketFalso.ultimo.entrar();
    window.dispatchEvent(new Event('offline'));
    expect(cliente.estado().conexion).toBe('reconectando');
    expect(cliente.accion(terminar)).toBe(false);
    window.dispatchEvent(new Event('online'));
    SocketFalso.ultimo.entrar();
    expect(cliente.estado().conexion).toBe('conectado');
  });

  it('funciona aunque localStorage no esté disponible', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.caer();
    vi.advanceTimersByTime(TIEMPOS.esperaMinimaMs);
    SocketFalso.ultimo.abrir();
    expect(SocketFalso.ultimo.enviados[0]).toMatchObject({ token: TOKEN });
  });

  it('no reintenta si la sala no existe', () => {
    SocketFalso.ultimo.abrir();
    SocketFalso.ultimo.recibir({ t: 'error', codigo: 'salaInexistente', mensaje: 'No existe.' });
    vi.advanceTimersByTime(60_000);
    expect(SocketFalso.todos).toHaveLength(1);
    expect(cliente.estado().rechazo?.mensaje).toBe('No existe.');
  });

  it('avisa y sigue si llega un mensaje que no cumple el contrato', () => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir('esto no es JSON');
    SocketFalso.ultimo.recibir(
      JSON.stringify({ ...mensajeVista(1), vista: { ...vista, semilla: 7 } }),
    );
    expect(cliente.estado()).toMatchObject({ conexion: 'conectado', vista: null });
    expect(cliente.estado().aviso).not.toBeNull();
  });
});

describe('reconexión', () => {
  it('vuelve con el token y espera cada vez más', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.caer();
    expect(cliente.estado().conexion).toBe('reconectando');

    for (const espera of [1_000, 2_000, 4_000, 8_000, 15_000, 15_000]) {
      const antes = SocketFalso.todos.length;
      vi.advanceTimersByTime(espera - 1);
      expect(SocketFalso.todos).toHaveLength(antes);
      vi.advanceTimersByTime(1);
      expect(SocketFalso.todos).toHaveLength(antes + 1);
      SocketFalso.ultimo.caer();
    }

    vi.advanceTimersByTime(TIEMPOS.esperaMaximaMs);
    SocketFalso.ultimo.entrar();
    expect(SocketFalso.ultimo.enviados[0]).toEqual({ t: 'unirse', apodo: 'Ana', token: TOKEN });
    expect(cliente.estado()).toMatchObject({ conexion: 'conectado', fallos: 0 });
  });

  it('da la conexión por perdida si el servidor no contesta al latido', () => {
    SocketFalso.ultimo.entrar();
    vi.advanceTimersByTime(TIEMPOS.latidoMs);
    expect(SocketFalso.ultimo.crudos.at(-1)).toBe('ping');
    SocketFalso.ultimo.recibir('pong');
    vi.advanceTimersByTime(TIEMPOS.silencioMs);
    expect(cliente.estado().conexion).toBe('conectado');

    vi.advanceTimersByTime(TIEMPOS.latidoMs);
    expect(cliente.estado().conexion).toBe('reconectando');
  });

  /** Corta y vuelve a entrar; devuelve las acciones enviadas por la conexión nueva. */
  const volverAEntrar = () => {
    SocketFalso.ultimo.caer();
    vi.advanceTimersByTime(TIEMPOS.esperaMaximaMs);
    SocketFalso.ultimo.entrar();
    return SocketFalso.ultimo.enviados.filter((m) => m.t === 'accion');
  };

  it('sin conexión no envía órdenes nuevas', () => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(mensajeVista(1));
    SocketFalso.ultimo.caer();
    expect(cliente.accion(terminar)).toBe(false);
  });

  it('si se pierde la respuesta, pregunta con el mismo identificador', () => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(mensajeVista(1));
    cliente.accion(reforzar);
    const id = idEnviado();
    expect(volverAEntrar()).toEqual([
      { t: 'accion', idAccion: id, versionEstado: 1, accion: reforzar },
    ]);
    // La vista de entrada no contesta a la orden; la que lleva su identificador, sí.
    SocketFalso.ultimo.recibir(mensajeVista(2));
    expect(cliente.estado()).toMatchObject({ cumplidas: 0, pendiente: { accion: id } });
    SocketFalso.ultimo.recibir(mensajeVista(2, id));
    expect(cliente.estado()).toMatchObject({ cumplidas: 1, pendiente: { accion: null } });
    expect(volverAEntrar()).toEqual([]);
  });

  it('vuelve a entrar para preguntar si el servidor se queda callado', () => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(mensajeVista(1));
    cliente.accion(terminar);
    const id = idEnviado();
    vi.advanceTimersByTime(TIEMPOS.respuestaMs);
    expect(cliente.estado()).toMatchObject({ conexion: 'reconectando', pendiente: { accion: id } });
  });
});

describe('órdenes', () => {
  beforeEach(() => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(mensajeVista(5));
  });

  it('no envía dos veces la misma orden y usa un identificador nuevo en cada intento', () => {
    expect(cliente.accion(terminar)).toBe(true);
    expect(cliente.accion(terminar)).toBe(false);
    const primero = idEnviado();
    expect(SocketFalso.ultimo.enviados.filter((m) => m.t === 'accion')).toEqual([
      { t: 'accion', idAccion: primero, versionEstado: 5, accion: terminar },
    ]);

    SocketFalso.ultimo.recibir(mensajeVista(6, primero));
    expect(cliente.estado().cumplidas).toBe(1);
    expect(cliente.accion(terminar)).toBe(true);
    expect(idEnviado()).not.toBe(primero);
    for (const m of SocketFalso.ultimo.enviados)
      expect(esquemaMensajeCliente.safeParse(m).success).toBe(true);
  });

  it('una vista causada por otra persona no da por contestada la orden', () => {
    cliente.accion(terminar);
    SocketFalso.ultimo.recibir(mensajeVista(6));
    expect(cliente.estado().pendiente.accion).toBe(idEnviado());
  });

  it.each(['antes', 'después'])('no repite un ataque por su cuenta: vista %s del error', (orden) => {
    cliente.accion(atacar);
    const error: MensajeServidor = {
      t: 'error',
      idAccion: idEnviado(),
      codigo: 'versionAntigua',
      mensaje: 'Versión antigua.',
    };
    const mensajes = [mensajeVista(8), error];
    if (orden === 'después') mensajes.reverse();
    for (const m of mensajes) SocketFalso.ultimo.recibir(m);

    // La orden sigue preparada: no se ha cumplido.
    expect(cliente.estado()).toMatchObject({ version: 8, cumplidas: 0, pendiente: { accion: null } });
    expect(cliente.estado().aviso?.codigo).toBe('versionAntigua');
    expect(cliente.accion(atacar)).toBe(true);
    expect(SocketFalso.ultimo.enviados.at(-1)).toMatchObject({ versionEstado: 8 });
  });

  const antigua = (): MensajeServidor => ({
    t: 'error',
    idAccion: idEnviado(),
    codigo: 'versionAntigua',
    mensaje: 'Versión antigua.',
  });

  it.each(['antes', 'después'])(
    'repite una compra contra la vista nueva si otra persona firma un pacto: vista %s del error',
    (orden) => {
      cliente.accion(reforzar);
      const primero = idEnviado();
      const mensajes = [mensajeVista(8), antigua()];
      if (orden === 'después') mensajes.reverse();
      for (const m of mensajes) SocketFalso.ultimo.recibir(m);
      expect(idEnviado()).not.toBe(primero);
      expect(SocketFalso.ultimo.enviados.filter((m) => m.t === 'accion')).toHaveLength(2);
      expect(SocketFalso.ultimo.enviados.at(-1)).toMatchObject({ versionEstado: 8, accion: reforzar });
      expect(cliente.estado()).toMatchObject({ aviso: null, pendiente: { accion: idEnviado() } });
      SocketFalso.ultimo.recibir(mensajeVista(9, idEnviado()));
      expect(cliente.estado()).toMatchObject({ cumplidas: 1, pendiente: { accion: null } });
    },
  );

  it('no repite nada en otro turno', () => {
    cliente.accion(terminar);
    SocketFalso.ultimo.recibir(antigua());
    const siguiente = mensajeVista(8) as Extract<MensajeServidor, { t: 'vista' }>;
    const turno = { ...vista.turno, numero: vista.turno.numero + 1, jugadorId: 'j2' };
    SocketFalso.ultimo.recibir({ ...siguiente, vista: { ...vista, turno } });
    expect(SocketFalso.ultimo.enviados.filter((m) => m.t === 'accion')).toHaveLength(1);
    expect(cliente.estado()).toMatchObject({ cumplidas: 0, pendiente: { accion: null } });
  });

  it('permite negociar mientras hay una acción en camino y enseña el error del servidor', () => {
    cliente.accion(terminar);
    expect(cliente.diplomacia({ tipo: 'proponer', para: 'j2' })).toBe(true);
    SocketFalso.ultimo.recibir({
      t: 'error',
      idAccion: idEnviado(),
      codigo: 'errorInterno',
      mensaje: 'Todavía no hay pactos.',
    });
    expect(cliente.estado().aviso?.mensaje).toBe('Todavía no hay pactos.');
    expect(cliente.estado().pendiente).toMatchObject({ diplomacia: null });
    expect(cliente.estado().pendiente.accion).not.toBeNull();
  });

  it('no añade dos bots con un doble clic', () => {
    expect(cliente.anadirBot()).toBe(true);
    expect(cliente.anadirBot()).toBe(false);
  });

  it('quita bots y recupera el control, de una orden en una', () => {
    const sala: MensajeServidor = { t: 'sala', ...ESCENARIOS.miTurno.sala };
    expect(cliente.quitarBot('j4')).toBe(true);
    expect(SocketFalso.ultimo.enviados.at(-1)).toEqual({ t: 'quitarBot', jugadorId: 'j4' });
    expect(cliente.volver()).toBe(false);
    SocketFalso.ultimo.recibir(sala);
    expect(cliente.volver()).toBe(true);
    expect(SocketFalso.ultimo.enviados.at(-1)).toEqual({ t: 'volver' });
    for (const m of SocketFalso.ultimo.enviados)
      expect(esquemaMensajeCliente.safeParse(m).success).toBe(true);
  });

  it('corrige la diferencia con el reloj del servidor', () => {
    SocketFalso.ultimo.recibir({
      t: 'vista',
      partida: 1,
      version: 6,
      vista,
      finTurnoMs: Date.now() + 100_000,
      ahoraMs: Date.now() + 70_000,
    });
    expect(cliente.estado().desfaseMs).toBe(70_000);
  });
});

describe('revancha', () => {
  const de = (partida: number, version: number, cambios: Partial<typeof vista> = {}) => {
    const mensaje = mensajeVista(version) as Extract<MensajeServidor, { t: 'vista' }>;
    return { ...mensaje, partida, vista: { ...vista, ...cambios } };
  };
  const mensajes = () => SocketFalso.ultimo.enviados.map((m) => m.t);
  const empezada: MensajeServidor = {
    t: 'error',
    codigo: 'partidaEmpezada',
    mensaje: 'La partida ya ha empezado.',
  };

  beforeEach(() => {
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(de(1, 5));
    SocketFalso.ultimo.recibir({
      t: 'eventos',
      partida: 1,
      version: 5,
      eventos: [{ tipo: 'turnoTerminado', jugadorId: 'j2' }],
    });
  });

  it('se pide una vez aunque se haga doble clic', () => {
    expect(cliente.revancha()).toBe(true);
    expect(cliente.revancha()).toBe(false);
    expect(SocketFalso.ultimo.enviados.at(-1)).toEqual({ t: 'revancha', partida: 1 });
  });

  it('empieza sin nada de la anterior', () => {
    SocketFalso.ultimo.recibir({
      t: 'eventos',
      partida: 2,
      version: 9,
      eventos: [{ tipo: 'partidaIniciada', orden: ['j1', 'j2'] }],
    });
    SocketFalso.ultimo.recibir(de(2, 9));
    expect(cliente.estado().cronica.map((e) => e.evento.tipo)).toEqual(['partidaIniciada']);
    expect(cliente.estado()).toMatchObject({ partida: 2, version: 9 });
  });

  it('una orden que quedaba en camino no se repite en la nueva, aunque el turno coincida', () => {
    cliente.accion(terminar);
    const id = idEnviado();
    SocketFalso.ultimo.recibir(de(2, 9));
    expect(cliente.estado().pendiente.accion).toBeNull();
    SocketFalso.ultimo.recibir({
      t: 'error',
      idAccion: id,
      codigo: 'versionAntigua',
      mensaje: 'Versión antigua.',
    });
    expect(mensajes()).toEqual(['unirse', 'accion']);
    expect(cliente.estado().aviso).toBeNull();
  });

  it('tampoco si la partida cambió mientras no había conexión', () => {
    cliente.accion(terminar);
    SocketFalso.ultimo.caer();
    vi.advanceTimersByTime(TIEMPOS.esperaMaximaMs);
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.recibir(de(2, 9));
    SocketFalso.ultimo.recibir({
      t: 'error',
      idAccion: idEnviado(),
      codigo: 'versionAntigua',
      mensaje: 'Versión antigua.',
    });
    // Al entrar se pregunta por ella con su versión de entonces, que el servidor rechaza.
    expect(mensajes()).toEqual(['unirse', 'accion']);
    expect(SocketFalso.ultimo.enviados.at(-1)).toMatchObject({ versionEstado: 5 });
    expect(cliente.estado()).toMatchObject({ aviso: null, pendiente: { accion: null } });
    expect(cliente.estado().cronica).toEqual([]);
  });

  it('quien se queda fuera sigue viendo el final y no vuelve a intentarlo', () => {
    SocketFalso.ultimo.recibir(de(1, 6, { fase: 'terminada' }));
    SocketFalso.ultimo.recibir(empezada);
    vi.advanceTimersByTime(TIEMPOS.esperaMaximaMs);
    expect(SocketFalso.todos).toHaveLength(1);
    expect(cliente.estado()).toMatchObject({
      vista: { fase: 'terminada' },
      rechazo: { codigo: 'partidaEmpezada' },
    });
  });

  it('dice que se va al salir, pero no al perder la conexión', () => {
    const cerrar = vi.spyOn(SocketFalso.prototype, 'close');
    window.dispatchEvent(new Event('offline'));
    expect(cerrar).toHaveBeenLastCalledWith(undefined);
    window.dispatchEvent(new Event('online'));
    SocketFalso.ultimo.entrar();
    cliente.detener();
    expect(cerrar).toHaveBeenLastCalledWith(CIERRE_AL_SALIR);
  });
});

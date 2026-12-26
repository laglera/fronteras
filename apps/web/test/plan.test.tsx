import { RUTAS } from '@fronteras/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { crearPartida, planAgotado } from '../src/red/api';
import { ClienteWebSocket, TIEMPOS } from '../src/red/cliente';
import { CODIGO, SocketFalso } from './ayudas';

const HOY_NO = 'Hoy ya no caben más partidas. Vuelve mañana.';
/** Lo que contesta Cloudflare en lugar del juego. */
const PORTADA = () => new Response('<!doctype html>', { status: 200 });
const responder = (respuesta: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async () => respuesta());
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
/** Dos intentos seguidos sin que la conexión llegue a abrirse. */
async function noAbre() {
  await act(async () => SocketFalso.ultimo.caer());
  await act(() => vi.advanceTimersByTimeAsync(TIEMPOS.esperaMinimaMs));
  await act(async () => SocketFalso.ultimo.caer());
  await act(() => vi.advanceTimersByTimeAsync(0));
}

beforeEach(() => {
  SocketFalso.todos = [];
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.stubGlobal('WebSocket', Object.assign(SocketFalso, { OPEN: 1 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('plan del día agotado', () => {
  it.each([
    ['la portada', PORTADA],
    ['que el método no vale', () => new Response('', { status: 405 })],
    ['su página de error', () => new Response('error code: 1027', { status: 429 })],
    [
      'el propio juego',
      () => Response.json({ codigo: 'sinPlazasHoy', mensaje: HOY_NO }, { status: 503 }),
    ],
  ])('al crear una partida lo dice si contesta %s', async (_, respuesta) => {
    responder(respuesta);
    expect(await crearPartida()).toEqual({ ok: false, mensaje: HOY_NO });
  });

  it('no lo confunde con una avería, con el límite por conexión ni con estar sin red', async () => {
    responder(() => new Response('', { status: 502 }));
    expect(await crearPartida()).toMatchObject({ mensaje: expect.stringMatching(/Prueba otra vez/) });
    expect(await planAgotado()).toBe(false);
    const mensaje = 'Has creado muchas partidas seguidas.';
    responder(() => Response.json({ codigo: 'demasiadasPartidas', mensaje }, { status: 429 }));
    expect(await crearPartida()).toEqual({ ok: false, mensaje });
    responder(() => Response.json({ codigo: 'noEncontrado', mensaje: '' }, { status: 404 }));
    expect(await planAgotado()).toBe(false);
    responder(() => Promise.reject(new TypeError('sin red')));
    expect(await planAgotado()).toBe(false);
  });

  it('una sala que no abre deja de intentarlo y lo dice', async () => {
    vi.useFakeTimers();
    const fetch = responder(PORTADA);
    const cliente = new ClienteWebSocket({
      codigo: CODIGO,
      apodo: 'Ana',
      crearSocket: (url) => new SocketFalso(url),
    });
    cliente.iniciar();
    await noAbre();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(RUTAS.crearPartida);
    expect(cliente.estado()).toMatchObject({
      conexion: 'cerrado',
      rechazo: { codigo: 'sinPlazasHoy', mensaje: HOY_NO },
    });
    await vi.advanceTimersByTimeAsync(TIEMPOS.esperaMaximaMs * 2);
    expect(SocketFalso.todos).toHaveLength(2);
  });

  it('un corte normal no pregunta nada: la conexión sí se había abierto', async () => {
    vi.useFakeTimers();
    const fetch = responder(PORTADA);
    const cliente = new ClienteWebSocket({
      codigo: CODIGO,
      apodo: 'Ana',
      crearSocket: (url) => new SocketFalso(url),
    });
    cliente.iniciar();
    SocketFalso.ultimo.entrar();
    SocketFalso.ultimo.caer();
    await vi.advanceTimersByTimeAsync(TIEMPOS.esperaMinimaMs);
    expect(fetch).not.toHaveBeenCalled();
    cliente.detener();
  });

  it('la búsqueda de partida aleatoria también lo dice', async () => {
    responder(PORTADA);
    const usuario = userEvent.setup();
    render(<App />);
    await usuario.type(screen.getByLabelText('Tu apodo'), 'Ana');
    vi.useFakeTimers();
    act(() => screen.getByRole('button', { name: 'Partida aleatoria' }).click());
    await noAbre();
    expect(screen.getByRole('alert').textContent).toBe(HOY_NO);
  });
});

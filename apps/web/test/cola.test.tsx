import type { MensajeCola } from '@fronteras/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { leerToken } from '../src/red/almacen';
import { CODIGO, SocketFalso, TOKEN } from './ayudas';

const socket = () => SocketFalso.ultimo;
const llega = (mensaje: MensajeCola) => act(() => socket().recibir(JSON.stringify(mensaje)));
const cola = (personas: number): MensajeCola => {
  const ahoraMs = Date.now();
  return { t: 'cola', personas, ahoraMs, empiezaMs: ahoraMs + 25_000 };
};

async function buscar() {
  const usuario = userEvent.setup();
  render(<App />);
  await usuario.type(screen.getByLabelText('Tu apodo'), 'Ana');
  await usuario.click(screen.getByRole('button', { name: 'Partida aleatoria' }));
  act(() => socket().abrir());
  return usuario;
}

describe('partida aleatoria', () => {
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

  it('pide un apodo antes de buscar', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Partida aleatoria' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Escribe tu apodo/);
    expect(SocketFalso.todos).toHaveLength(0);
  });

  it('enseña quién espera y, al emparejar, entra con su token por otra conexión', async () => {
    await buscar();
    expect(socket().url).toMatch(/\/api\/cola\/ws$/);
    expect(socket().enviados).toEqual([{ t: 'unirse', apodo: 'Ana' }]);
    llega(cola(1));
    expect(screen.getByRole('timer').textContent).toBe('0:25');
    expect(screen.getByText(/contra tres bots/)).toBeTruthy();
    llega(cola(3));
    expect(screen.getByText('3 personas reunidas de 4')).toBeTruthy();

    const deLaCola = socket();
    llega({ t: 'emparejado', codigo: CODIGO, jugadorId: 'j1', token: TOKEN });
    expect(deLaCola.readyState).toBe(3);
    expect(leerToken(CODIGO)).toBe(TOKEN);
    expect(window.location.pathname).toBe(`/p/${CODIGO}`);
    act(() => socket().abrir());
    expect(socket()).not.toBe(deLaCola);
    expect(socket().enviados).toEqual([{ t: 'unirse', apodo: 'Ana', token: TOKEN }]);
  });

  it('cancelar cierra la conexión y vuelve al inicio', async () => {
    const usuario = await buscar();
    llega(cola(1));
    await usuario.click(screen.getByRole('button', { name: 'Cancelar la búsqueda' }));
    expect(socket().readyState).toBe(3);
    expect(window.location.pathname).toBe('/');
  });

  it('si se corta vuelve a buscar, y si el servidor falla deja repetir', async () => {
    const usuario = await buscar();
    vi.useFakeTimers();
    act(() => socket().caer());
    expect(screen.getByText(/Volviendo a buscar/)).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1_000));
    expect(SocketFalso.todos).toHaveLength(2);
    vi.useRealTimers();
    act(() => socket().abrir());
    llega({ t: 'error', codigo: 'errorInterno', mensaje: 'Algo ha fallado.' });
    expect(screen.getByRole('alert').textContent).toBe('Algo ha fallado.');
    await usuario.click(screen.getByRole('button', { name: 'Volver a buscar' }));
    expect(SocketFalso.todos).toHaveLength(3);
  });
});

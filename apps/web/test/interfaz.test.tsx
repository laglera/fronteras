import type { EstadoPartida } from '@fronteras/shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { CODIGO, SocketFalso, TOKEN } from './ayudas';
import { mostrar } from './mostrar';

describe('sala', () => {
  it('añade y quita bots y avisa de que con 3 participantes un bot ocupa el cuarto puesto', async () => {
    const { usuario, cliente } = mostrar(ESCENARIOS.sala);
    const anadir = () => screen.getByRole('button', { name: 'Añadir un bot' });
    await usuario.click(anadir());
    expect(screen.queryByText(/ocupará el cuarto puesto/)).toBeNull();
    await usuario.click(anadir());
    expect(screen.getByText(/ocupará el cuarto puesto/)).toBeTruthy();
    expect(screen.getByText('Lo ocupará un bot')).toBeTruthy();
    // Dos en la sala y el que llegará al empezar.
    expect(screen.getAllByText('Bot')).toHaveLength(3);

    const quitar = vi.spyOn(cliente, 'quitarBot');
    await usuario.click(screen.getByRole('button', { name: 'Quitar a Bot 3' }));
    expect(quitar).toHaveBeenCalledWith('j3');
    expect(screen.queryByText(/ocupará el cuarto puesto/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quitar a Ana' })).toBeNull();
  });
});

describe('final', () => {
  const con = (resultado: EstadoPartida['resultado']): Escenario => ({
    ...ESCENARIOS.final,
    partida: { ...ESCENARIOS.final.partida, resultado },
  });

  it('enseña el ganador, la clasificación y vuelve al inicio', async () => {
    const { usuario } = mostrar(ESCENARIOS.final);
    expect(screen.getByRole('heading', { name: 'Has ganado' })).toBeTruthy();
    expect(screen.getAllByRole('rowheader')).toHaveLength(4);
    window.history.replaceState(null, '', '/p/ABC234');
    await usuario.click(screen.getByRole('button', { name: 'Volver al inicio' }));
    expect(window.location.pathname).toBe('/');
  });

  it('también con empate', () => {
    mostrar(con({ ...ESCENARIOS.final.partida.resultado!, ganador: null, motivo: 'empate' }));
    expect(screen.getByRole('heading', { name: 'Empate' })).toBeTruthy();
  });
});

describe('de la portada a la sala', () => {
  beforeEach(() => {
    SocketFalso.todos = [];
    vi.stubGlobal('WebSocket', Object.assign(SocketFalso, { OPEN: 1 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('crea una partida, entra y solo deja empezar con dos participantes', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ codigo: CODIGO }))));
    render(<App />);
    const crear = screen.getByRole('button', { name: 'Jugar con amigos' });
    await usuario.click(crear);
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/Escribe tu apodo/)).toBeTruthy();

    await usuario.type(screen.getByLabelText('Tu apodo'), 'Ana');
    await usuario.dblClick(crear);
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${CODIGO}`));
    expect(fetch).toHaveBeenCalledTimes(1);

    const ana = { id: 'j1', apodo: 'Ana', esBot: false, conectado: true, sustituidoPorBot: false };
    const sala = {
      t: 'sala',
      codigo: CODIGO,
      tipo: 'privada',
      fase: 'esperando',
      anfitrion: 'j1',
      participantes: [ana],
      revancha: null,
    } as const;
    act(() => {
      SocketFalso.ultimo.entrar();
      SocketFalso.ultimo.recibir({ ...sala, participantes: [ana] });
    });
    const empezar = screen.getByRole<HTMLButtonElement>('button', { name: 'Empezar la partida' });
    expect(empezar.disabled).toBe(true);
    expect(screen.getByText(/Falta 1 participante/)).toBeTruthy();
    expect(document.body.innerHTML).not.toContain(TOKEN);

    act(() =>
      SocketFalso.ultimo.recibir({ ...sala, participantes: [ana, { ...ana, id: 'j2', apodo: 'Leo' }] }),
    );
    await usuario.click(empezar);
    expect(SocketFalso.ultimo.enviados.at(-1)).toEqual({ t: 'empezar' });
  });

  it('un enlace compartido pide el apodo y quien no es anfitrión no puede empezar', async () => {
    const usuario = userEvent.setup();
    window.history.replaceState(null, '', `/p/${CODIGO.toLowerCase()}`);
    render(<App />);
    await usuario.type(screen.getByLabelText('Tu apodo'), 'Leo{Enter}');
    const datos = { esBot: false, conectado: true, sustituidoPorBot: false };
    act(() => {
      SocketFalso.ultimo.entrar();
      SocketFalso.ultimo.recibir({
        t: 'sala',
        codigo: CODIGO,
        tipo: 'privada',
        fase: 'esperando',
        anfitrion: 'j2',
        participantes: [
          { id: 'j2', apodo: 'Ana', ...datos },
          { id: 'j1', apodo: 'Leo', ...datos },
        ],
        revancha: null,
      });
    });
    expect(screen.queryByRole('button', { name: 'Empezar la partida' })).toBeNull();
    expect(screen.getByText(/empezará la partida/)).toBeTruthy();
  });
});

import type { Evento, VistaPartida } from '@fronteras/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClienteSimulado } from '../src/demo/clienteSimulado';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Inicio } from '../src/pantallas/Inicio';
import type { EstadoCliente } from '../src/red/tipos';
import { sonido } from '../src/sonido/motor';
import { SonidoPartida } from '../src/sonido/SonidoPartida';
import { mostrar, territorio } from './mostrar';

const espias = {
  entrar: vi.spyOn(sonido, 'entrar'),
  salir: vi.spyOn(sonido, 'salir'),
  permitirMusica: vi.spyOn(sonido, 'permitirMusica'),
  tension: vi.spyOn(sonido, 'tension'),
  ocultar: vi.spyOn(sonido, 'ocultar'),
  efecto: vi.spyOn(sonido, 'efecto'),
};
beforeEach(() => {
  for (const espia of Object.values(espias)) espia.mockClear();
});

afterEach(() => void vi.useRealTimers());

const estadoDe = (escenario: keyof typeof ESCENARIOS): EstadoCliente =>
  new ClienteSimulado(ESCENARIOS[escenario]).estado();

const suena = () => espias.efecto.mock.calls.map(([efecto]) => efecto);

describe('el sonido durante la partida', () => {
  const miTurno: Evento = {
    tipo: 'turnoIniciado',
    jugadorId: 'j1',
    ronda: 1,
    tropas: 3,
    porTerritorios: 3,
    continentes: [],
  };
  const enPartida = estadoDe('miTurno');
  const con = (cambios: Partial<EstadoCliente>, eventos: Evento[] = []): EstadoCliente => ({
    ...enPartida,
    finTurnoMs: null,
    cronica: eventos.map((evento, i) => ({ id: 1_000 + i, evento })),
    ...cambios,
  });

  it('en la sala no hay música; al empezar entra y al terminar sale', () => {
    const { rerender } = render(<SonidoPartida estado={con({ vista: null })} />);
    expect(espias.entrar).not.toHaveBeenCalled();
    rerender(<SonidoPartida estado={con({})} />);
    expect(espias.entrar).toHaveBeenCalledTimes(1);
    const terminada: VistaPartida = { ...enPartida.vista!, fase: 'terminada' };
    rerender(<SonidoPartida estado={con({ vista: terminada })} />);
    expect(espias.salir).toHaveBeenCalledTimes(1);
  });

  it('la música espera a que el juego lleve un rato en pantalla', () => {
    vi.useFakeTimers();
    render(<SonidoPartida estado={con({})} />);
    expect(espias.permitirMusica).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(espias.permitirMusica).toHaveBeenCalledTimes(1);
  });

  it('el primer turno se oye aunque el aviso llegue antes que la partida', () => {
    const { rerender } = render(<SonidoPartida estado={con({ vista: null })} />);
    rerender(<SonidoPartida estado={con({ vista: null }, [miTurno])} />);
    rerender(<SonidoPartida estado={con({}, [miTurno])} />);
    expect(suena()).toEqual(['tu-turno']);
  });

  it('lo que ya había al recargar o pasó sin conexión no suena', () => {
    const { rerender } = render(<SonidoPartida estado={con({}, [miTurno])} />);
    rerender(<SonidoPartida estado={con({ conexion: 'reconectando' }, [miTurno, miTurno])} />);
    rerender(<SonidoPartida estado={con({}, [miTurno, miTurno])} />);
    expect(suena()).toEqual([]);
    rerender(<SonidoPartida estado={con({}, [miTurno, miTurno, miTurno])} />);
    expect(suena()).toEqual(['tu-turno']);
  });

  it('avisa de los últimos cinco segundos del turno propio', () => {
    vi.useFakeTimers();
    const finTurnoMs = Date.now() + 7_500;
    render(<SonidoPartida estado={con({ finTurnoMs, desfaseMs: 0 })} />);
    expect(suena()).toEqual([]);
    for (let i = 0; i < 24; i++) act(() => void vi.advanceTimersByTime(500));
    expect(suena()).toEqual(Array(5).fill('tiempo'));
  });

  it('sigue a la pestaña cuando se oculta', () => {
    const oculta = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    render(<SonidoPartida estado={con({})} />);
    expect(espias.ocultar).toHaveBeenLastCalledWith(true);
    oculta.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    expect(espias.ocultar).toHaveBeenLastCalledWith(false);
    oculta.mockRestore();
  });
});

describe('los mandos del sonido', () => {
  const panel = () => within(screen.getByRole('complementary', { name: 'Sonido' }));
  const interruptor = (name: string) => panel().getByRole<HTMLInputElement>('switch', { name });
  const volumen = (name: string) => panel().getByRole<HTMLInputElement>('slider', { name });

  it('cada canal se apaga y se regula aparte, y se recuerda', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: 'Sonido' }));
    expect(interruptor('Música').checked).toBe(true);
    expect(volumen('Volumen de la música').value).toBe('22');
    expect(volumen('Volumen de los efectos').value).toBe('50');

    fireEvent.change(volumen('Volumen de los efectos'), {
      target: { value: '80' },
    });
    await usuario.click(interruptor('Música'));
    expect(volumen('Volumen de la música').disabled).toBe(true);
    expect(volumen('Volumen de los efectos').disabled).toBe(false);
    expect(JSON.parse(localStorage.getItem('fronteras:sonido')!)).toEqual({
      musica: { encendido: false, volumen: 0.22 },
      efectos: { encendido: true, volumen: 0.8 },
    });
  });

  it('el botón dice cuándo está todo apagado', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: 'Sonido' }));
    await usuario.click(interruptor('Música'));
    await usuario.click(interruptor('Efectos'));
    await usuario.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Sonido, apagado' })).toBeTruthy();
  });

  it('abrir la rueda de un territorio se oye', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    expect(suena()).toEqual(['tocar']);
  });
});

describe('los créditos', () => {
  const obligatorios = (creditos: HTMLElement) => {
    for (const texto of [
      'Nicholaus P. Brosowsky',
      'Alexander Holm',
      'Natural Earth',
      'Imágenes de la Tierra: NASA Earth Observatory (Blue Marble y Black Marble)',
    ])
      expect(creditos.textContent).toContain(texto);
    expect(
      within(creditos)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toContain('https://creativecommons.org/licenses/by/3.0/');
  };

  it('se llega desde la portada', async () => {
    render(<Inicio alEntrar={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Créditos' }));
    expect(screen.getByRole('heading', { name: 'Créditos' })).toBeTruthy();
    obligatorios(document.body);
  });

  it('se llega desde la partida', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: 'Sonido' }));
    await usuario.click(screen.getByRole('button', { name: 'Créditos' }));
    obligatorios(screen.getByRole('complementary', { name: 'Créditos' }));
  });
});

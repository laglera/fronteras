import type { Evento } from '@fronteras/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClienteSimulado } from '../src/demo/clienteSimulado';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Partida } from '../src/pantallas/Partida';
import type { EstadoCliente } from '../src/red/tipos';
import { territorio } from './mostrar';

const TRAICION: Evento = {
  tipo: 'pactoTraicionado',
  pacto: { id: 'p1', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
  por: 'j2',
};
const entero = () => screen.queryByText(/No podrá aliarse con nadie durante 2 rondas/);
const tira = () => screen.queryByRole('button', { name: 'Ver el aviso de traición' });
const pasar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

/** La partida en el momento en que un socio rompe su alianza. */
function traicionar(escenario = ESCENARIOS.miTurno) {
  const cliente = new ClienteSimulado({ ...escenario, segundos: 86_400 });
  const antes = cliente.estado();
  const pantalla = (estado: EstadoCliente) => (
    <Partida cliente={cliente} estado={estado} vista={estado.vista!} />
  );
  const { rerender } = render(pantalla(antes));
  const llega = (id: number) => {
    const cronica = [...antes.cronica, { id, evento: TRAICION }];
    rerender(pantalla({ ...antes, cronica }));
  };
  llega(1_000);
  return { llega };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('el aviso de una traición', () => {
  it('se ve entero unos 4 segundos, se recoge y se puede volver a abrir', () => {
    traicionar();
    // Un lector de pantalla lo anuncia al aparecer.
    expect(entero()?.closest('[aria-live="polite"]')).toBeTruthy();
    expect(tira()).toBeNull();
    pasar(3_900);
    expect(entero()).toBeTruthy();
    pasar(200);
    expect(entero()).toBeNull();

    fireEvent.click(tira()!);
    expect(tira()).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Cerrar el aviso de traición' }),
    );
    // Quien lo ha abierto lo lee sin prisa.
    pasar(20_000);
    expect(entero()).toBeTruthy();
    fireEvent.click(document.activeElement!);
    expect(entero() ?? tira()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Crónica/ }));
    expect(screen.getByRole('complementary').textContent).toContain('¡Traición! Leo ha roto');
  });

  it('se recoge al tocar el mapa, y ese toque cuenta', () => {
    traicionar();
    const canada = territorio('Canadá Este');
    fireEvent.pointerDown(canada);
    fireEvent.pointerUp(canada);
    fireEvent.click(canada);
    expect(screen.getByRole('group', { name: 'Qué hacer en Canadá Este' })).toBeTruthy();
    pasar(200);
    expect(entero()).toBeNull();
    expect(tira()).toBeTruthy();
  });

  it('otra traición se vuelve a ver entera', () => {
    const { llega } = traicionar();
    pasar(5_000);
    llega(1_001);
    expect(entero()).toBeTruthy();
    expect(tira()).toBeNull();
  });

  it('una propuesta de alianza, que pide una decisión, sigue a la vista', () => {
    traicionar(ESCENARIOS.pactos);
    fireEvent.pointerUp(territorio('Canadá Este'));
    pasar(10_000);
    expect(entero()).toBeNull();
    expect(screen.getByRole('button', { name: 'Marta te propone una alianza' })).toBeTruthy();
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { ClienteSimulado } from '../src/demo/clienteSimulado';
import type { Escenario } from '../src/demo/escenarios';
import { Mesa } from '../src/pantallas/Mesa';

/** Dibuja un escenario con el cliente simulado, sin que los demás jueguen solos. */
export function mostrar(escenario: Escenario) {
  const cliente = new ClienteSimulado(escenario);
  const enviar = cliente.accion;
  const acciones = vi.spyOn(cliente, 'accion');
  const diplomacia = vi.spyOn(cliente, 'diplomacia');
  render(<Mesa cliente={cliente} />);
  return { cliente, enviar, acciones, diplomacia, usuario: userEvent.setup() };
}

export const territorio = (nombre: string) =>
  screen.getByRole('button', { name: new RegExp(`^${nombre},`) });

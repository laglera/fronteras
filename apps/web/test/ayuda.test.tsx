import { BALANCE } from '@fronteras/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Inicio } from '../src/pantallas/Inicio';
import { mostrar, territorio } from './mostrar';

const AVISO = 'Toca un territorio';
const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const conTiempo = (nombre: keyof typeof ESCENARIOS) =>
  mostrar({ ...ESCENARIOS[nombre], segundos: 86_400 });

// Tras una orden se ignoran medio segundo los toques: aquí ese tiempo no corre.
beforeEach(() => {
  let ahora = 0;
  const real = Date.now.bind(Date);
  const espia = vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
  return () => espia.mockRestore();
});

describe('aviso de la primera partida', () => {
  it('se va al tocar un territorio y no vuelve', async () => {
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(AVISO)).toBeTruthy();
    await usuario.click(territorio('Canadá Este'));
    expect(screen.queryByText(AVISO)).toBeNull();
    await usuario.click(boton('Cerrar la tarjeta'));
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('dice también cómo se gana', () => {
    conTiempo('miTurno');
    expect(
      screen.getByText('Ganas con 15 territorios o con más puntos tras 10 rondas.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /^triángulo: Tú/ }).textContent).toContain('5 de 15');
  });

  it('no sale a quien ya lo ha visto', () => {
    localStorage.setItem('fronteras:avisos', 'ordenes');
    conTiempo('miTurno');
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('se anuncia sin llevarse el foco y se cierra con Escape', async () => {
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(AVISO).closest('[role="status"]')).toBeTruthy();
    expect(boton('Entendido')).not.toBe(document.activeElement);
    await usuario.keyboard('{Escape}');
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('sin almacenamiento sale igual, y una sola vez', async () => {
    const bloquear = () => {
      throw new Error('bloqueado');
    };
    const espias = (['getItem', 'setItem'] as const).map((m) =>
      vi.spyOn(Storage.prototype, m).mockImplementation(bloquear),
    );
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(AVISO)).toBeTruthy();
    await usuario.click(boton('Entendido'));
    expect(screen.queryByText(AVISO)).toBeNull();
    for (const espia of espias) espia.mockRestore();
  });

  it('no sale en el turno de otra persona', () => {
    conTiempo('turnoAjeno');
    expect(screen.queryByText(AVISO)).toBeNull();
  });
});

describe('«Cómo se juega»', () => {
  const REGLA =
    'Para quedarte un territorio necesitas tropas suficientes para controlar a su población.';

  it('se abre en la partida sin tapar el reloj y deja repetir el aviso', async () => {
    localStorage.setItem('fronteras:avisos', 'ordenes');
    const { usuario } = conTiempo('miTurno');
    await usuario.click(boton('Cómo se juega'));
    const panel = within(screen.getByRole('complementary', { name: 'Cómo se juega' }));
    expect(panel.getByText(REGLA)).toBeTruthy();
    expect(panel.getByText(`${BALANCE.partida.territoriosParaGanar} territorios`)).toBeTruthy();
    expect(screen.getByRole('timer')).toBeTruthy();
    await usuario.click(panel.getByRole('button', { name: 'Repetir el aviso del primer turno' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByText(AVISO)).toBeTruthy();
  });

  it('también está en el turno de otra persona', async () => {
    const { usuario } = conTiempo('turnoAjeno');
    await usuario.click(boton('Cómo se juega'));
    expect(screen.getByText(REGLA)).toBeTruthy();
  });

  it('se lee desde el inicio y vuelve a él', () => {
    render(<Inicio alEntrar={() => {}} />);
    fireEvent.click(boton('Cómo se juega'));
    expect(screen.getByText(REGLA)).toBeTruthy();
    fireEvent.click(boton('Repetir el aviso del primer turno'));
    expect(screen.getByText('Lo verás en tu próximo turno.')).toBeTruthy();
    fireEvent.click(boton('Volver'));
    expect(boton('Jugar con amigos')).toBeTruthy();
  });
});

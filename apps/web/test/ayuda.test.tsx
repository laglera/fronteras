import { territoriosParaGanar } from '@fronteras/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Inicio } from '../src/pantallas/Inicio';
import { mostrar, territorio } from './mostrar';

const AVISO = 'Toca un territorio que brille';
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
    await usuario.click(territorio('Rusia'));
    expect(screen.queryByText(AVISO)).toBeNull();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it('dice también cómo se gana', () => {
    conTiempo('miTurno');
    expect(
      screen.getByText('Ganas con 18 territorios o si tienes más que nadie tras 10 rondas.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /^triángulo: Tú/ }).textContent).toContain('9 de 18');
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

  it('en la primera ronda dice que aún no se ataca, y el de atacar sale en la segunda', async () => {
    const { usuario } = conTiempo('cuatro');
    expect(screen.queryByText(AVISO)).toBeNull();
    expect(screen.getByText('Prepara tus fronteras')).toBeTruthy();
    await usuario.click(boton('Entendido'));
    expect(screen.queryByText('Prepara tus fronteras')).toBeNull();
    expect(localStorage.getItem('fronteras:avisos')).toBe('preparar');
    cleanup();
    conTiempo('miTurno');
    expect(screen.getByText(AVISO)).toBeTruthy();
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
  const REGLA = 'cuesta las tropas que haya allí más 3';

  it('se abre en la partida sin tapar el reloj y deja repetir el aviso', async () => {
    localStorage.setItem('fronteras:avisos', 'ordenes');
    const { usuario } = conTiempo('miTurno');
    await usuario.click(boton('Cómo se juega'));
    const panel = within(screen.getByRole('complementary', { name: 'Cómo se juega' }));
    expect(panel.getByText(REGLA)).toBeTruthy();
    expect(panel.getByText(`${territoriosParaGanar(4)} territorios`)).toBeTruthy();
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

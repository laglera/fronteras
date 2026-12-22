import { BALANCE } from '@fronteras/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Inicio } from '../src/pantallas/Inicio';
import { mostrar, territorio } from './mostrar';

const RECLUTAR = 'Toca uno de tus territorios';
const ATACAR = 'Toca desde dónde atacas';
const MOVER = 'Toca de dónde salen las tropas';
const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const conTiempo = (nombre: keyof typeof ESCENARIOS) =>
  mostrar({ ...ESCENARIOS[nombre], segundos: 86_400 });

// Los botones que cambian de función ignoran medio segundo los toques: aquí ese tiempo no corre.
beforeEach(() => {
  let ahora = 0;
  const real = Date.now.bind(Date);
  const espia = vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
  return () => espia.mockRestore();
});

describe('avisos de la primera partida', () => {
  it('sale uno por paso, se va al hacer lo que dice y no vuelve', async () => {
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(RECLUTAR)).toBeTruthy();
    await usuario.click(territorio('Canadá Este'));
    expect(screen.queryByText(RECLUTAR)).toBeNull();
    await usuario.click(boton('Deshacer todo'));
    expect(screen.queryByText(RECLUTAR)).toBeNull();

    await usuario.click(boton('Ir a atacar'));
    expect(screen.getByText(ATACAR)).toBeTruthy();
    await usuario.click(territorio('Países Nórdicos'));
    expect(screen.queryByText(ATACAR)).toBeNull();
    await usuario.click(boton('Cancelar'));
    await usuario.click(boton('Ir a mover'));
    expect(screen.getByText(MOVER)).toBeTruthy();
    await usuario.click(boton('Entendido'));
    expect(screen.queryByText(MOVER)).toBeNull();
  });

  it('el primero dice también cómo se gana', async () => {
    const OBJETIVO = 'Ganas con 15 territorios o con más puntos tras 10 rondas.';
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(OBJETIVO)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^triángulo: Tú/ }).textContent).toContain('5 de 15');
    await usuario.click(boton('Ir a atacar'));
    expect(screen.queryByText(OBJETIVO)).toBeNull();
  });

  it('no salen a quien ya los ha visto', () => {
    localStorage.setItem('fronteras:avisos', 'reclutar,atacar,mover');
    conTiempo('miTurno');
    expect(screen.queryByText(RECLUTAR)).toBeNull();
  });

  it('se anuncian sin llevarse el foco y se cierran con Escape', async () => {
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(RECLUTAR).closest('[role="status"]')).toBeTruthy();
    expect(boton('Entendido')).not.toBe(document.activeElement);
    await usuario.keyboard('{Escape}');
    expect(screen.queryByText(RECLUTAR)).toBeNull();
  });

  it('un paso saltado no gasta el suyo', async () => {
    const { usuario } = conTiempo('dos');
    await usuario.click(boton('Ir a atacar'));
    expect(screen.getByText(MOVER)).toBeTruthy();
    expect(localStorage.getItem('fronteras:avisos')).toBe('reclutar');
  });

  it('sin almacenamiento salen igual, y una sola vez', async () => {
    const bloquear = () => {
      throw new Error('bloqueado');
    };
    const espias = (['getItem', 'setItem'] as const).map((m) =>
      vi.spyOn(Storage.prototype, m).mockImplementation(bloquear),
    );
    const { usuario } = conTiempo('miTurno');
    expect(screen.getByText(RECLUTAR)).toBeTruthy();
    await usuario.click(boton('Entendido'));
    expect(screen.queryByText(RECLUTAR)).toBeNull();
    for (const espia of espias) espia.mockRestore();
  });

  it('no salen en el turno de otra persona', () => {
    conTiempo('turnoAjeno');
    expect(screen.queryByText(RECLUTAR)).toBeNull();
  });
});

describe('«Cómo se juega»', () => {
  const REGLA =
    'Para quedarte un territorio necesitas tropas suficientes para controlar a su población.';

  it('se abre en la partida sin tapar el reloj y deja repetir los avisos', async () => {
    localStorage.setItem('fronteras:avisos', 'reclutar,atacar,mover');
    const { usuario } = conTiempo('miTurno');
    await usuario.click(boton('Cómo se juega'));
    const panel = within(screen.getByRole('complementary', { name: 'Cómo se juega' }));
    expect(panel.getByText(REGLA)).toBeTruthy();
    expect(panel.getByText(`${BALANCE.partida.territoriosParaGanar} territorios`)).toBeTruthy();
    expect(screen.getByRole('timer')).toBeTruthy();
    await usuario.click(panel.getByRole('button', { name: 'Repetir los avisos de cada paso' }));
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.getByText(RECLUTAR)).toBeTruthy();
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
    fireEvent.click(boton('Repetir los avisos de cada paso'));
    expect(screen.getByText('Los verás en tu próximo turno.')).toBeTruthy();
    fireEvent.click(boton('Volver'));
    expect(boton('Jugar con amigos')).toBeTruthy();
  });
});

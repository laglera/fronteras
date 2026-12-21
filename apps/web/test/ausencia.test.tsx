import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { mostrar } from './mostrar';

describe('ausencia', () => {
  it('avisa de que juega un bot y deja volver', async () => {
    const { usuario, cliente } = mostrar(ESCENARIOS.ausente);
    expect(screen.getByText('Un bot está jugando por ti')).toBeTruthy();
    const volver = vi.spyOn(cliente, 'volver');
    await usuario.click(screen.getByRole('button', { name: 'Volver a jugar' }));
    expect(volver).toHaveBeenCalledOnce();
    expect(screen.queryByText('Un bot está jugando por ti')).toBeNull();
  });

  it('no dice nada a quien está jugando', () => {
    mostrar(ESCENARIOS.miTurno);
    expect(screen.queryByText('Un bot está jugando por ti')).toBeNull();
  });
});

import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { darPorVisto } from '../src/partida/primeraVez';
import { mostrar } from './mostrar';

/** Un móvil en vertical en el que el mapa llega a su sitio sin animación. */
beforeEach(() =>
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: !consulta.startsWith('(min-width'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })),
);
afterEach(() => vi.unstubAllGlobals());

const boton = (name: string) => screen.getByRole('button', { name });
const encuadre = () => {
  const { style } = screen.getByRole('group', { name: 'Mapa del mundo' });
  return ['--s', '--x', '--y'].map((v) => style.getPropertyValue(v)).join(' ');
};

describe('el mapa al volver al paso 1', () => {
  // Los avisos de la primera partida cambian el hueco del mapa.
  beforeEach(() => (['reclutar', 'atacar'] as const).forEach(darPorVisto));

  it('encuadra los territorios propios si alguno ha quedado fuera', async () => {
    const { usuario } = mostrar({ ...ESCENARIOS.miTurno, segundos: 86_400 });
    const alEmpezar = encuadre();
    await usuario.click(boton('Ir a atacar'));
    for (let i = 0; i < 4; i++) await usuario.click(boton('Acercar'));
    const cerca = encuadre();
    expect(cerca).not.toBe(alEmpezar);
    await usuario.click(boton('Volver al paso 1, Reclutar'));
    expect(encuadre()).toBe(alEmpezar);
  });

  it('no se mueve si ya se ven todos', async () => {
    const { usuario } = mostrar({ ...ESCENARIOS.miTurno, segundos: 86_400 });
    const alEmpezar = encuadre();
    await usuario.click(boton('Ir a atacar'));
    await usuario.click(boton('Alejar'));
    const lejos = encuadre();
    expect(lejos).not.toBe(alEmpezar);
    await usuario.click(boton('Volver al paso 1, Reclutar'));
    expect(encuadre()).toBe(lejos);
  });
});

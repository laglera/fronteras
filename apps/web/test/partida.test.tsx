import { motor } from '@fronteras/engine';
import { esquemaMensajeServidor, esquemaVista } from '@fronteras/shared';
import { act, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { mostrar, territorio } from './mostrar';

describe('escenarios de la demostración', () => {
  it.each(Object.entries<Escenario>(ESCENARIOS))('%s cumple los contratos y se dibuja', (_, e) => {
    if (e.partida) esquemaVista.parse(motor.vistaPara(e.partida, 'j1'));
    esquemaMensajeServidor.parse({ t: 'sala', ...e.sala });
    esquemaMensajeServidor.parse({ t: 'eventos', version: 1, eventos: e.eventos });
    mostrar(e);
    expect(screen.getByRole('main')).toBeTruthy();
  });
});

describe('situación', () => {
  it('enseña turno, tiempo, recursos y jugadores con su símbolo', () => {
    mostrar(ESCENARIOS.miTurno);
    expect(screen.getByText('Tu turno')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toMatch(/^0:5\d$/);
    for (const dato of ['Ronda', 'Oro', 'Comida']) expect(screen.getByText(dato)).toBeTruthy();
    const jugadores = within(screen.getByRole('list', { name: 'Jugadores' }));
    expect(jugadores.getByRole('button', { name: /^triángulo: Tú, 5 territorios/ })).toBeTruthy();
    expect(
      jugadores.getByRole('button', { name: /^cruz: Bruno, Bot, 4 territorios/ }),
    ).toBeTruthy();
  });

  it('en el turno de un bot cuenta lo que hace', () => {
    mostrar(ESCENARIOS.bot);
    expect(screen.getByText('Turno de Bruno')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Bruno ha atacado Egipto y Arabia/ })).toBeTruthy();
    expect(screen.getByText('Juega Bruno')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Terminar/ })).toBeNull();
  });

  it('abre y cierra la crónica y el marcador', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: /Crónica/ }));
    const panel = screen.getByRole('complementary', { name: 'Crónica' });
    expect(within(panel).getByText(/Leo ha reclutado 2 tropas/)).toBeTruthy();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('complementary')).toBeNull();
    await usuario.click(screen.getByRole('button', { name: /^círculo: Leo/ }));
    expect(screen.getByRole('complementary', { name: 'Marcador' })).toBeTruthy();
    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});

describe('territorios', () => {
  it('se recorren con las flechas y se eligen con Intro', async () => {
    const { usuario } = mostrar(ESCENARIOS.turnoAjeno);
    act(() => territorio('Canadá Oeste').focus());
    await usuario.keyboard('{ArrowRight}{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(territorio('EE. UU. Este'));
    expect(screen.getByRole('heading', { name: 'EE. UU. Este' })).toBeTruthy();
  });

  it('en el turno ajeno se miran, con lo demás en «Más detalles»', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.turnoAjeno);
    await usuario.click(territorio('Canadá Oeste'));
    expect(screen.getByText(/6 tropas · 14 de población/)).toBeTruthy();
    expect(screen.queryByText('Guarnición')).toBeNull();
    await usuario.click(screen.getByRole('button', { name: 'Más detalles' }));
    const panel = within(screen.getByRole('complementary', { name: 'Canadá Oeste' }));
    for (const dato of ['Tropas', 'Guarnición', 'Población', 'Lealtad', 'Milicia'])
      expect(panel.getByText(dato)).toBeTruthy();
    for (const dato of ['Suministro', 'Terreno', 'Fortificación'])
      expect(panel.getByText(dato)).toBeTruthy();
    await usuario.keyboard('{Escape}{Escape}');
    expect(screen.queryByRole('heading', { name: 'Canadá Oeste' })).toBeNull();
    expect(acciones).not.toHaveBeenCalled();
  });

  it('«Más detalles» se cierra al cambiar de orden y no vuelve solo', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    const panel = () => screen.queryByRole('complementary');
    await usuario.click(screen.getByRole('button', { name: 'Ir a atacar' }));
    await usuario.click(territorio('Países Nórdicos'));
    await usuario.click(screen.getByRole('button', { name: 'Más detalles' }));
    expect(panel()).toBeTruthy();
    await usuario.click(territorio('Rusia'));
    expect(panel()).toBeNull();
    await usuario.click(screen.getByRole('button', { name: 'Más detalles' }));
    expect(panel()).toBeTruthy();
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(panel()).toBeNull();
    await usuario.click(territorio('Rusia'));
    expect(panel()).toBeNull();
  });

  it('avisa de los propios que tienen problemas', async () => {
    const { usuario } = mostrar(ESCENARIOS.cerco);
    const etiqueta = (nombre: string) => territorio(nombre).getAttribute('aria-label');
    expect(etiqueta('Canadá Este')).toContain('faltan 2 tropas para controlarlo');
    expect(etiqueta('EE. UU. Oeste')).toContain('a punto de rebelarse');
    expect(etiqueta('Europa Occidental')).toContain('aislado de tu capital');
    expect(etiqueta('Canadá Oeste')).not.toMatch(/falta|rebelarse|aislado/);
    await usuario.click(territorio('Europa Occidental'));
    expect(screen.getByText('Aislado de tu capital: aquí no puedes reclutar.')).toBeTruthy();
    await usuario.click(territorio('EE. UU. Oeste'));
    expect(screen.getByText('A punto de rebelarse.')).toBeTruthy();
  });
});

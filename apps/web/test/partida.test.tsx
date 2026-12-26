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
    esquemaMensajeServidor.parse({ t: 'eventos', partida: 1, version: 1, eventos: e.eventos });
    mostrar(e);
    expect(screen.getByRole('main')).toBeTruthy();
  });
});

describe('situación', () => {
  it('enseña turno, tiempo, recursos y jugadores con su símbolo', () => {
    mostrar(ESCENARIOS.miTurno);
    expect(screen.getByText('Tu turno')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toMatch(/^0:5\d$/);
    expect(screen.getByText('Ronda')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Ganas \+11 por turno/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^11 tropas para reforzar/ })).toBeTruthy();
    const jugadores = within(screen.getByRole('list', { name: 'Jugadores' }));
    expect(jugadores.getByRole('button', { name: /^triángulo: Tú, 9 territorios/ })).toBeTruthy();
    expect(
      jugadores.getByRole('button', { name: /^cruz: Bruno, Bot, 8 territorios/ }),
    ).toBeTruthy();
  });

  it('en el turno de un bot cuenta lo que hace', () => {
    mostrar(ESCENARIOS.bot);
    expect(screen.getByText('Turno de Bruno')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Bruno te ha quitado Egipto y Libia/ })).toBeTruthy();
    expect(screen.getByText('Juega Bruno')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Terminar/ })).toBeNull();
  });

  it('abre y cierra la crónica y el marcador', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: /Crónica/ }));
    const panel = screen.getByRole('complementary', { name: 'Crónica' });
    expect(within(panel).getByText(/Leo ha reforzado Alaska y Canadá Oeste con 2 tropas/)).toBeTruthy();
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
    act(() => territorio('EE. UU. Oeste').focus());
    await usuario.keyboard('{ArrowRight}{ArrowDown}');
    expect(document.activeElement).toBe(territorio('México y Centroamérica'));
    await usuario.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'México y Centroamérica' })).toBeTruthy();
  });

  it('en el turno ajeno se miran, sin poder ordenar nada', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.turnoAjeno);
    await usuario.click(territorio('Europa Central'));
    expect(screen.getByText(/^· 10 tropas/)).toBeTruthy();
    // Lejos del primer toque: en el mismo sitio y tan seguido sería el final de un doble clic.
    const target = screen.getByRole('button', { name: 'Reforzar' });
    await usuario.pointer({ keys: '[MouseLeft]', target, coords: { clientX: 60, clientY: 40 } });
    expect(screen.getByText('No es tu turno.')).toBeTruthy();
    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('heading', { name: 'Europa Central' })).toBeNull();
    expect(acciones).not.toHaveBeenCalled();
  });
});

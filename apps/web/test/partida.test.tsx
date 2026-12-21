import { motor } from '@fronteras/engine';
import { esquemaMensajeServidor, esquemaVista } from '@fronteras/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
    expect(jugadores.getByRole('button', { name: /^cruz: Bruno, Bot, 4 territorios/ })).toBeTruthy();
  });

  it('en el turno de un bot cuenta lo que hace', () => {
    mostrar(ESCENARIOS.bot);
    expect(screen.getByText('Turno de Bruno')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^Bruno ha atacado Egipto y Arabia/ })).toBeTruthy();
    expect(screen.getByText('2 órdenes en este turno')).toBeTruthy();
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

describe('territorios y órdenes', () => {
  it('se recorren con las flechas y se eligen con Intro', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    act(() => territorio('Canadá Oeste').focus());
    await usuario.keyboard('{ArrowRight}{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(territorio('EE. UU. Este'));
    expect(screen.getByRole('heading', { name: 'EE. UU. Este' })).toBeTruthy();
  });

  it('enseña las variables, las órdenes posibles y por qué no se puede con las demás', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Oeste'));
    for (const dato of ['Tropas', 'Guarnición', 'Población', 'Lealtad', 'Milicia'])
      expect(screen.getByText(dato)).toBeTruthy();
    for (const dato of ['Suministro', 'Terreno', 'Fortificación'])
      expect(screen.getByText(dato)).toBeTruthy();
    const ordenes = within(screen.getByRole('list', { name: 'Órdenes' }));
    expect(ordenes.getByRole('button', { name: /^Mover/ })).toBeTruthy();
    expect(ordenes.queryByRole('button', { name: /^Atacar/ })).toBeNull();
    expect(ordenes.getByText(/no tiene al lado a quién atacar/)).toBeTruthy();
  });

  it('en el turno ajeno se consultan los territorios y se explica por qué no hay órdenes', async () => {
    const { usuario } = mostrar(ESCENARIOS.turnoAjeno);
    await usuario.click(territorio('Canadá Oeste'));
    expect(screen.getByText(/No es tu turno/)).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Órdenes' })).toBeNull();
  });

  it('distingue ganar de ocupar y ataca eligiendo en el mapa', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Países Nórdicos'));
    await usuario.click(screen.getByRole('button', { name: /^Atacar/ }));
    await usuario.click(territorio('Europa Occidental'));
    const cantidad = screen.getByRole('spinbutton');
    fireEvent.change(cantidad, { target: { value: '5' } });

    expect(screen.getByRole('heading', { name: /pero no puedes quedártela$/ })).toBeTruthy();
    expect(screen.getByText(/exige 3 tropas y te quedarían menos/)).toBeTruthy();
    const ocupar = screen.getByText('Ocupar').parentElement!;
    expect(ocupar.textContent).toBe('Ocupar0 %');

    await usuario.click(screen.getByRole('button', { name: /^Enviar \d+ para asegurarla$/ }));
    expect(screen.getByRole('heading', { name: 'Ganas y te la quedas' })).toBeTruthy();
    expect(ocupar.textContent).toBe('Ocupar100 %');

    const enviadas = Number((cantidad as HTMLInputElement).value);
    await usuario.click(screen.getByRole('button', { name: 'Atacar' }));
    expect(acciones).toHaveBeenCalledWith({
      tipo: 'atacar',
      origen: 'no-c',
      destino: 'no-f',
      tropas: enviadas,
    });
    expect(await screen.findByRole('heading', { name: 'Has ocupado Europa Occidental' })).toBeTruthy();
    expect(territorio('Europa Occidental').getAttribute('aria-label')).toContain('tuyo');
  });

  it('prepara un ataque desde la ficha del territorio enemigo', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    await usuario.click(screen.getByRole('button', { name: /^Atacar desde Países Nórdicos/ }));
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuemax')).toBe('10');
    await usuario.click(screen.getByRole('button', { name: 'Ver el cálculo' }));
    expect(screen.getByRole('complementary', { name: 'Cálculo del ataque' })).toBeTruthy();
  });

  it('recluta, fortifica y mueve', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(screen.getByRole('button', { name: /^Reclutar/ }));
    await usuario.click(screen.getByRole('button', { name: 'Una más' }));
    await usuario.click(screen.getByRole('button', { name: 'Reclutar' }));
    expect(acciones).toHaveBeenLastCalledWith({ tipo: 'reclutar', territorio: 'no-b', tropas: 2 });
    await usuario.click(await screen.findByRole('button', { name: /^Fortificar/ }));
    await usuario.click(screen.getByRole('button', { name: 'Fortificar' }));
    expect(acciones).toHaveBeenLastCalledWith({ tipo: 'fortificar', territorio: 'no-b' });
    await usuario.click(await screen.findByRole('button', { name: /^Mover/ }));
    await usuario.click(territorio('Canadá Oeste'));
    await usuario.click(screen.getByRole('button', { name: 'Mover' }));
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'mover',
      origen: 'no-b',
      destino: 'no-a',
      tropas: 6,
    });
  });

  it('Escape deshace los pasos de uno en uno', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(screen.getByRole('button', { name: /^Reclutar/ }));
    await usuario.keyboard('{Escape}');
    expect(screen.getByRole('heading', { name: 'Canadá Este' })).toBeTruthy();
    await usuario.keyboard('{Escape}');
    expect(screen.getByRole('heading', { name: 'Elige un territorio' })).toBeTruthy();
  });

  it('termina el turno, y sin conexión no deja enviar órdenes', async () => {
    const { usuario, cliente, acciones } = mostrar(ESCENARIOS.miTurno);
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    const terminar = screen.getByRole<HTMLButtonElement>('button', { name: 'Terminar turno' });
    expect(terminar.disabled).toBe(true);
    act(() => cliente.alternarConexion());
    await usuario.click(terminar);
    expect(acciones).toHaveBeenCalledWith({ tipo: 'terminarTurno' });
    await waitFor(() => expect(screen.getByText('Turno de Leo')).toBeTruthy());
  });
});

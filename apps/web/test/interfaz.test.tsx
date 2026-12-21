import {
  CONEXIONES,
  esquemaMensajeServidor,
  esquemaVista,
  TERRITORIO_IDS,
  type VistaPartida,
} from '@fronteras/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ClienteSimulado } from '../src/demo/clienteSimulado';
import { consultasSimuladas } from '../src/demo/consultasSimuladas';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { GEOMETRIA_AMPLIA, GEOMETRIA_ESTRECHA } from '../src/mapa/geometria';
import { ContextoConsultas } from '../src/motor/consultas';
import { Mesa } from '../src/pantallas/Mesa';
import { CODIGO, SocketFalso, TOKEN } from './ayudas';

function mostrar(escenario: Escenario) {
  const cliente = new ClienteSimulado(escenario);
  const acciones = vi.spyOn(cliente, 'accion');
  const diplomacia = vi.spyOn(cliente, 'diplomacia');
  render(
    <ContextoConsultas value={consultasSimuladas}>
      <Mesa cliente={cliente} />
    </ContextoConsultas>,
  );
  return { cliente, acciones, diplomacia, usuario: userEvent.setup() };
}
const territorio = (nombre: string) => screen.getByRole('button', { name: new RegExp(`^${nombre},`) });

describe('escenarios de la demostración', () => {
  it.each(Object.entries(ESCENARIOS))('%s cumple los contratos y se dibuja', (_, escenario) => {
    if (escenario.vista) esquemaVista.parse(escenario.vista);
    esquemaMensajeServidor.parse({ t: 'sala', ...escenario.sala });
    esquemaMensajeServidor.parse({ t: 'eventos', version: 1, eventos: escenario.eventos });
    mostrar(escenario);
    expect(screen.getByRole('main')).toBeTruthy();
  });
});

describe('mapa', () => {
  it.each([GEOMETRIA_AMPLIA, GEOMETRIA_ESTRECHA])('dibuja 24 territorios y 40 conexiones', (g) => {
    expect(new Set(Object.values(g.contornos)).size).toBe(TERRITORIO_IDS.length);
    expect(g.caminos).toHaveLength(CONEXIONES.length);
    // Las otras dos conexiones son las diagonales del centro.
    expect(g.lados.filter((l) => l.territorios[1] !== null)).toHaveLength(CONEXIONES.length - 2);
    expect(JSON.stringify(g)).not.toContain('null,null');
  });

  it('se recorre con las flechas y se elige con Intro', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    act(() => territorio('Canadá Oeste').focus());
    await usuario.keyboard('{ArrowRight}{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(territorio('EE. UU. Este'));
    expect(screen.getByRole('heading', { name: 'EE. UU. Este' })).toBeTruthy();
  });
});

describe('partida', () => {
  it('enseña turno, tiempo, recursos y variables del territorio', () => {
    mostrar(ESCENARIOS.miTurno);
    expect(screen.getByText('Tu turno')).toBeTruthy();
    expect(screen.getByRole('timer').textContent).toMatch(/^0:5\d$/);
    for (const dato of ['Oro', 'Comida', 'Población', 'Lealtad', 'Terreno', 'Fortificación'])
      expect(screen.getByText(dato)).toBeTruthy();
    for (const dato of ['Suministro', 'Tropas', 'Guarnición', 'Milicia'])
      expect(screen.getByText(dato)).toBeTruthy();
    expect(screen.getByText(/No disponible: No hay ningún vecino/)).toBeTruthy();
  });

  it('en el turno ajeno explica por qué no hay órdenes', () => {
    mostrar(ESCENARIOS.turnoAjeno);
    expect(screen.getByText('Turno de Leo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Terminar/ })).toBeNull();
    expect(screen.getByText('Ahora juega otra persona.')).toBeTruthy();
  });

  it('explica la victoria sin ocupación y ataca eligiendo en el mapa', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.sinOcupacion);
    await usuario.click(territorio('EE. UU. Este'));
    await usuario.click(screen.getByRole('button', { name: /^Atacar/ }));
    await usuario.click(territorio('Europa Occidental'));

    const previa = screen.getByRole('region', { name: 'Vista previa del combate' });
    expect(within(previa).getByText('Puedes ganar')).toBeTruthy();
    expect(within(previa).getByText('No puedes ocupar')).toBeTruthy();
    expect(previa.textContent).toMatch(/hacen falta 4 para controlar a su población/);

    await usuario.click(screen.getByRole('button', { name: 'Atacar Europa Occidental con 7 tropas' }));
    expect(acciones).toHaveBeenCalledWith({
      tipo: 'atacar',
      origen: 'no-e',
      destino: 'no-f',
      tropas: 7,
    });
    expect(await screen.findByText('Victoria sin ocupación')).toBeTruthy();
  });

  it('recluta la cantidad elegida', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(screen.getByRole('button', { name: /^Reclutar/ }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } });
    await usuario.click(screen.getByRole('button', { name: /^Reclutar 3 tropas/ }));
    expect(acciones).toHaveBeenCalledWith({ tipo: 'reclutar', territorio: 'no-a', tropas: 3 });
  });

  it('sin conexión avisa y bloquea las órdenes', () => {
    const { cliente } = mostrar(ESCENARIOS.miTurno);
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    for (const boton of screen.getAllByRole<HTMLButtonElement>('button', { name: /^Terminar/ }))
      expect(boton.disabled).toBe(true);
  });
});

describe('pactos', () => {
  it('fuera del turno propio se responde, y traicionar pide confirmación', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.pactos);
    await usuario.click(screen.getByRole('tab', { name: /Pactos/ }));
    await usuario.click(screen.getByRole('button', { name: 'Traicionar…' }));
    expect(diplomacia).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog');
    expect(dialogo.textContent).toMatch(/Pierdes 25 de lealtad/);
    expect(dialogo.textContent).toMatch(/durante 2 rondas/);
    await usuario.click(within(dialogo).getByRole('button', { name: 'Traicionar' }));
    expect(diplomacia).toHaveBeenCalledWith({ tipo: 'traicionar', pactoId: 'p1' });

    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Aceptar' }).disabled).toBe(false),
    );
    await usuario.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(diplomacia).toHaveBeenLastCalledWith({
      tipo: 'responder',
      propuestaId: 'q1',
      aceptar: true,
    });
  });
});

describe('sala', () => {
  it('añade y quita bots y avisa de que con 3 participantes un bot ocupa el cuarto puesto', async () => {
    const { usuario, cliente } = mostrar(ESCENARIOS.sala);
    const anadir = () => screen.getByRole('button', { name: 'Añadir un bot' });
    await usuario.click(anadir());
    expect(screen.queryByText(/ocupará el cuarto puesto/)).toBeNull();
    await usuario.click(anadir());
    expect(screen.getByText(/ocupará el cuarto puesto/)).toBeTruthy();
    expect(screen.getByText('Lo ocupará un bot')).toBeTruthy();
    // Dos en la sala y el que llegará al empezar.
    expect(screen.getAllByText('Bot')).toHaveLength(3);

    const quitar = vi.spyOn(cliente, 'quitarBot');
    await usuario.click(screen.getByRole('button', { name: 'Quitar a Bot 3' }));
    expect(quitar).toHaveBeenCalledWith('j3');
    expect(screen.queryByText(/ocupará el cuarto puesto/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quitar a Ana' })).toBeNull();
  });
});

describe('final', () => {
  const con = (resultado: VistaPartida['resultado']): Escenario => ({
    ...ESCENARIOS.final,
    vista: { ...ESCENARIOS.final.vista, resultado },
  });

  it('enseña el ganador, la clasificación y vuelve al inicio', async () => {
    const { usuario } = mostrar(ESCENARIOS.final);
    expect(screen.getByRole('heading', { name: 'Has ganado' })).toBeTruthy();
    expect(screen.getAllByRole('rowheader')).toHaveLength(4);
    window.history.replaceState(null, '', '/p/ABC234');
    await usuario.click(screen.getByRole('button', { name: 'Volver al inicio' }));
    expect(window.location.pathname).toBe('/');
  });

  it('también con empate', () => {
    mostrar(con({ ...ESCENARIOS.final.vista.resultado!, ganador: null, motivo: 'empate' }));
    expect(screen.getByRole('heading', { name: 'Empate' })).toBeTruthy();
  });
});

describe('de la portada a la sala', () => {
  beforeEach(() => {
    SocketFalso.todos = [];
    vi.stubGlobal('WebSocket', Object.assign(SocketFalso, { OPEN: 1 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('crea una partida, entra y solo deja empezar con dos participantes', async () => {
    const usuario = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ codigo: CODIGO }))));
    render(<App />);
    const crear = screen.getByRole('button', { name: 'Jugar con amigos' });
    await usuario.click(crear);
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/Escribe tu apodo/)).toBeTruthy();

    await usuario.type(screen.getByLabelText('Tu apodo'), 'Ana');
    await usuario.dblClick(crear);
    await waitFor(() => expect(window.location.pathname).toBe(`/p/${CODIGO}`));
    expect(fetch).toHaveBeenCalledTimes(1);

    const ana = { id: 'j1', apodo: 'Ana', esBot: false, conectado: true, sustituidoPorBot: false };
    const sala = {
      t: 'sala',
      codigo: CODIGO,
      tipo: 'privada',
      fase: 'esperando',
      anfitrion: 'j1',
      participantes: [ana],
    } as const;
    act(() => {
      SocketFalso.ultimo.entrar();
      SocketFalso.ultimo.recibir({ ...sala, participantes: [ana] });
    });
    const empezar = screen.getByRole<HTMLButtonElement>('button', { name: 'Empezar la partida' });
    expect(empezar.disabled).toBe(true);
    expect(screen.getByText(/Falta 1 participante/)).toBeTruthy();
    expect(document.body.innerHTML).not.toContain(TOKEN);

    act(() =>
      SocketFalso.ultimo.recibir({ ...sala, participantes: [ana, { ...ana, id: 'j2', apodo: 'Leo' }] }),
    );
    await usuario.click(empezar);
    expect(SocketFalso.ultimo.enviados.at(-1)).toEqual({ t: 'empezar' });
  });

  it('un enlace compartido pide el apodo y quien no es anfitrión no puede empezar', async () => {
    const usuario = userEvent.setup();
    window.history.replaceState(null, '', `/p/${CODIGO.toLowerCase()}`);
    render(<App />);
    await usuario.type(screen.getByLabelText('Tu apodo'), 'Leo{Enter}');
    const datos = { esBot: false, conectado: true, sustituidoPorBot: false };
    act(() => {
      SocketFalso.ultimo.entrar();
      SocketFalso.ultimo.recibir({
        t: 'sala',
        codigo: CODIGO,
        tipo: 'privada',
        fase: 'esperando',
        anfitrion: 'j2',
        participantes: [
          { id: 'j2', apodo: 'Ana', ...datos },
          { id: 'j1', apodo: 'Leo', ...datos },
        ],
      });
    });
    expect(screen.queryByRole('button', { name: 'Empezar la partida' })).toBeNull();
    expect(screen.getByText(/empezará la partida/)).toBeTruthy();
  });
});

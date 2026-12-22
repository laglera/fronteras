import { motor } from '@fronteras/engine';
import { BALANCE, LATIDO, type EstadoPartida } from '@fronteras/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Mesa } from '../src/pantallas/Mesa';
import { MARGEN_ENVIO } from '../src/partida/useTurno';
import { ClienteWebSocket, TIEMPOS } from '../src/red/cliente';
import { CODIGO, ServidorFalso, SocketFalso } from './ayudas';
import { territorio } from './mostrar';

/*
 * La pantalla con la conexión de verdad y un servidor que responde cuando lo dice la prueba.
 */

let cliente: ClienteWebSocket;
let servidor: ServidorFalso;

const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const tocar = (nombre: string) => fireEvent.click(territorio(nombre));
const pulsar = (nombre: string | RegExp) => {
  // El botón ignora los toques justo después de cambiar de función.
  pasar(600);
  fireEvent.click(boton(nombre));
};
const pasar = (ms: number) => {
  for (let falta = ms; falta > 0; falta -= 5_000)
    act(() => {
      vi.advanceTimersByTime(Math.min(falta, 5_000));
      const socket = SocketFalso.ultimo;
      if (socket.crudos.at(-1) === LATIDO.ping) socket.recibir(LATIDO.pong);
    });
};
const atender = (opciones?: { callado: boolean }) => {
  let hubo = false;
  act(() => void (hubo = servidor.atender(opciones)));
  return hubo;
};
const atenderTodo = () => {
  while (atender());
};
const titular = () => screen.getByRole('heading', { level: 2 }).textContent;
const paso = () => document.querySelector('[aria-current="step"]')?.textContent;

function entrar(partida: EstadoPartida = ESCENARIOS.miTurno.partida, duracionMs?: number) {
  servidor = new ServidorFalso(partida, duracionMs);
  cliente.iniciar();
  render(<Mesa cliente={cliente} />);
  act(() => servidor.entrar());
}
/** El tiempo del turno se acaba en el servidor. */
const vencer = () =>
  act(() => {
    const r = motor.aplicarAccion(servidor.partida, 'j1', { tipo: 'terminarTurno' });
    if (!r.ok) throw new Error(r.error.mensaje);
    servidor.cambiar((p) => Object.assign(p, r.estado));
    servidor.finTurnoMs = Date.now() + BALANCE.turno.duracionMs;
    servidor.enviarVista();
  });

beforeEach(() => {
  vi.useFakeTimers();
  SocketFalso.todos = [];
  cliente = new ClienteWebSocket({
    codigo: CODIGO,
    apodo: 'Ana',
    crearSocket: (url) => new SocketFalso(url),
  });
});
afterEach(() => {
  act(() => cliente.detener());
  vi.useRealTimers();
});

describe('reclutar con mala conexión', () => {
  const marcarTres = () => {
    for (const n of ['Canadá Este', 'Canadá Este', 'Canadá Oeste', 'EE. UU. Este']) tocar(n);
  };

  it('un corte a mitad de la cadena no compra dos veces ni pierde nada', () => {
    entrar();
    const { oro } = servidor.partida.jugadores[0]!;
    marcarTres();
    pulsar('Reclutar 4 e ir a atacar');
    atender();
    // La segunda se cumple, pero su respuesta se pierde con la conexión.
    atender({ callado: true });
    act(() => SocketFalso.ultimo.caer());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    pasar(TIEMPOS.esperaMinimaMs * 1.5);
    act(() => servidor.entrar());
    atenderTodo();
    expect(servidor.compras).toEqual(['no-b 2', 'no-a 1', 'no-e 1']);
    expect(servidor.partida.jugadores[0]!.oro).toBe(oro - 4 * BALANCE.reclutar.oroPorTropa);
    expect(titular()).toBe('Elige desde dónde atacas.');
  });

  it('si la partida cambia por el camino, lo repite contra lo nuevo sin contarlo como fallo', () => {
    entrar();
    marcarTres();
    pulsar('Reclutar 4 e ir a atacar');
    atender();
    act(() => servidor.cambiar(() => {}));
    atenderTodo();
    expect(servidor.compras).toEqual(['no-b 2', 'no-a 1', 'no-e 1']);
    expect(titular()).toBe('Elige desde dónde atacas.');
    expect(screen.queryByText(/No se ha podido|Ha cambiado/)).toBeNull();
  });

  it('si otra pestaña gasta el oro a mitad de la cadena, dice cuánto ya no cabe', () => {
    entrar();
    marcarTres();
    pulsar('Reclutar 4 e ir a atacar');
    servidor.cambiar((p) => (p.jugadores[0]!.oro = 5));
    atenderTodo();
    expect(servidor.compras).toEqual(['no-b 2']);
    expect(screen.getByText('Ya no caben 2 tropas de las que tenías marcadas.')).toBeTruthy();
  });
});

describe('fin del tiempo', () => {
  const margen = (territorios: number) =>
    MARGEN_ENVIO.fijoMs + territorios * MARGEN_ENVIO.porTerritorioMs;

  it('recluta lo marcado antes de que venza, sin cambiar de paso ni terminar', () => {
    entrar(undefined, 30_000);
    tocar('Canadá Este');
    tocar('Canadá Oeste');
    pasar(30_000 - margen(2) - 200);
    expect(atender()).toBe(false);
    expect(servidor.compras).toEqual([]);
    pasar(400);
    expect(screen.getByText('Queda poco tiempo: se reclutan ya 2 tropas.')).toBeTruthy();
    atenderTodo();
    expect(servidor.compras).toEqual(['no-b 1', 'no-a 1']);
    expect(
      screen.getByText('Quedaba poco tiempo: se han reclutado solas las tropas marcadas.'),
    ).toBeTruthy();
    expect(paso()).toBe('1Reclutar');
    expect(servidor.partida.turno.jugadorId).toBe('j1');
  });

  it('dice cuánto se ha quedado sin reclutar si no llega a tiempo', () => {
    entrar(undefined, 30_000);
    tocar('Canadá Este');
    tocar('Canadá Oeste');
    tocar('Canadá Oeste');
    pasar(30_000 - margen(2) + 100);
    atender();
    vencer();
    expect(servidor.compras).toEqual(['no-b 1']);
    atenderTodo();
    expect(
      screen.getByText('El turno acabó sin reclutar 2 tropas que tenías marcadas.'),
    ).toBeTruthy();
  });

  it('con un ataque sin confirmar no envía nada y deja la barra limpia', () => {
    entrar(undefined, 30_000);
    pulsar('Ir a atacar');
    tocar('Países Nórdicos');
    tocar('Rusia');
    expect(titular()).toBe('Conquistarás Rusia.');
    const enviados = SocketFalso.ultimo.enviados.length;
    pasar(29_000);
    vencer();
    expect(SocketFalso.ultimo.enviados).toHaveLength(enviados);
    expect(titular()).toBe('Leo está pensando');
    expect(screen.queryByRole('button', { name: 'Atacar' })).toBeNull();
    expect(screen.queryByText(/sin reclutar/)).toBeNull();
  });
});

describe('relevo por un bot', () => {
  it('mientras juega el bot no deja dar órdenes, y al volver se sigue donde toca', () => {
    entrar();
    servidor.relevado = true;
    act(() => servidor.enviarSala());
    expect(titular()).toBe('Un bot juega tu turno');
    expect(screen.queryByRole('button', { name: /Ir a|Terminar/ })).toBeNull();
    act(() => {
      // El bot ya ha movido tropas.
      servidor.cambiar((p) => (p.territorios['no-e'].agotadas = 2));
      servidor.enviarVista();
    });
    servidor.relevado = false;
    act(() => servidor.enviarSala());
    expect(titular()).toBe('Elige desde dónde atacas.');
    expect(screen.getByText('Para reclutar más, vuelve al paso 1.')).toBeTruthy();
  });
});

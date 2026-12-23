import { motor } from '@fronteras/engine';
import { BALANCE, LATIDO, type EstadoPartida } from '@fronteras/shared';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { Mesa } from '../src/pantallas/Mesa';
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
  // Justo después de una orden se ignoran los toques.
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

describe('reclutar y atacar con mala conexión', () => {
  const ordenar = () => {
    entrar();
    tocar('México');
    pulsar('Reclutar 3 y atacar 6 de oro');
  };
  const dueno = () => servidor.partida.territorios['so-d'].dueno;

  it('un corte a mitad no compra dos veces ni pierde el ataque', () => {
    ordenar();
    const { oro } = servidor.partida.jugadores[0]!;
    // Se recluta, pero la respuesta se pierde con la conexión.
    atender({ callado: true });
    act(() => SocketFalso.ultimo.caer());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    pasar(TIEMPOS.esperaMinimaMs * 1.5);
    act(() => servidor.entrar());
    atenderTodo();
    expect(servidor.compras).toEqual(['no-d 3']);
    expect(servidor.partida.jugadores[0]!.oro).toBe(oro - 3 * BALANCE.reclutar.oroPorTropa);
    expect(dueno()).toBe('j1');
  });

  it('si la partida cambia antes de reclutar, lo repite contra lo nuevo sin contarlo como fallo', () => {
    ordenar();
    act(() => servidor.cambiar(() => {}));
    atenderTodo();
    expect(servidor.compras).toEqual(['no-d 3']);
    expect(dueno()).toBe('j1');
    expect(screen.queryByText(/No se ha podido|Ha cambiado/)).toBeNull();
  });

  it('si cambia después de reclutar, el ataque no se repite solo: queda listo para confirmarlo', () => {
    ordenar();
    atender();
    act(() => servidor.cambiar(() => {}));
    atenderTodo();
    expect(servidor.compras).toEqual(['no-d 3']);
    expect(dueno()).toBe('j3');
    expect(screen.getByText(/^Algo ha cambiado justo cuando dabas la orden/)).toBeTruthy();
    pulsar('Atacar con 6');
    atenderTodo();
    expect(dueno()).toBe('j1');
  });

  it('si otra pestaña gasta el oro, no ataca y lo dice', () => {
    ordenar();
    servidor.cambiar((p) => (p.jugadores[0]!.oro = 3));
    atenderTodo();
    expect(servidor.compras).toEqual([]);
    expect(dueno()).toBe('j3');
    expect(screen.getByText(/^No se ha podido reclutar 3 tropas .* no se ha atacado\.$/)).toBeTruthy();
  });

  it('si el turno acaba entre las dos órdenes, el ataque no sale', () => {
    ordenar();
    const { enviados } = SocketFalso.ultimo;
    const antes = enviados.length;
    vencer();
    atenderTodo();
    expect(enviados).toHaveLength(antes);
    expect(dueno()).toBe('j3');
    expect(titular()).toBe('Leo está pensando');
  });
});

describe('fin del tiempo', () => {
  it('con un ataque sin confirmar no envía nada y deja la barra limpia', () => {
    entrar(undefined, 30_000);
    tocar('Rusia');
    expect(screen.getByText('Conquistarás Rusia.')).toBeTruthy();
    const enviados = SocketFalso.ultimo.enviados.length;
    pasar(29_000);
    vencer();
    expect(SocketFalso.ultimo.enviados).toHaveLength(enviados);
    expect(titular()).toBe('Leo está pensando');
    expect(screen.queryByRole('button', { name: /^Atacar/ })).toBeNull();
  });
});

describe('relevo por un bot', () => {
  const relevar = (relevado: boolean) => {
    servidor.relevado = relevado;
    act(() => servidor.enviarSala());
  };

  it('mientras juega el bot no deja dar órdenes, y al volver se sigue', () => {
    entrar();
    tocar('Rusia');
    relevar(true);
    expect(titular()).toBe('Un bot juega tu turno');
    expect(screen.queryByRole('button', { name: /^Atacar|^Terminar/ })).toBeNull();
    relevar(false);
    expect(titular()).toMatch(/^Puedes conquistar 4 territorios/);
    expect(boton('Terminar turno')).toBeTruthy();
  });

  it('en un móvil, al volver el turno el mapa encuadra los territorios propios', () => {
    vi.stubGlobal('matchMedia', (consulta: string) => ({
      matches: !consulta.startsWith('(min-width'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    localStorage.setItem('fronteras:avisos', 'ordenes');
    const encuadre = () => {
      const { style } = screen.getByRole('group', { name: 'Mapa del mundo' });
      return ['--s', '--x', '--y'].map((v) => style.getPropertyValue(v)).join(' ');
    };
    entrar();
    const alEmpezar = encuadre();
    relevar(true);
    for (let i = 0; i < 4; i++) pulsar('Acercar');
    const cerca = encuadre();
    expect(cerca).not.toBe(alEmpezar);
    // Recién movido, se deja donde está.
    relevar(false);
    expect(encuadre()).toBe(cerca);
    relevar(true);
    pasar(7_000);
    relevar(false);
    expect(encuadre()).toBe(alEmpezar);
    vi.unstubAllGlobals();
  });
});

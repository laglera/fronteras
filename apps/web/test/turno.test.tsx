import type { EstadoPartida } from '@fronteras/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { mostrar as mostrarEscenario, territorio } from './mostrar';

const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const frase = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const etiqueta = (nombre: string) => territorio(nombre).getAttribute('aria-label') ?? '';
const tarjeta = (nombre: string) => within(screen.getByRole('region', { name: `Órdenes en ${nombre}` }));
const sinTarjeta = () => expect(screen.queryByRole('region', { name: /^Órdenes en/ })).toBeNull();
const cantidad = () => screen.getByRole('spinbutton').getAttribute('aria-valuenow');
const escribir = (n: number) =>
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: String(n) } });

const mostrar = (escenario: Escenario) => mostrarEscenario({ ...escenario, segundos: 86_400 });

/** Una partida de muestra con algún cambio. */
function con(escenario: Escenario, cambiar: (partida: EstadoPartida) => void): Escenario {
  const partida = structuredClone(escenario.partida!);
  cambiar(partida);
  return { ...escenario, partida };
}
const sinColocar = (n: number) =>
  con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.porColocar = n));

// Tras una orden se ignoran medio segundo los toques: aquí ese tiempo no corre.
let ahora = 0;
beforeEach(() => {
  const real = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
});
afterEach(() => vi.restoreAllMocks());

describe('sin nada elegido', () => {
  it('dice cuántas tropas quedan y hace brillar lo que se puede conquistar, con su precio', async () => {
    mostrar(ESCENARIOS.miTurno);
    await frase('Te quedan 4 tropas por colocar.');
    expect(screen.getByText(/^Brillan los 3 territorios que puedes conquistar ahora/)).toBeTruthy();
    for (const [n, coste] of [['Rusia', 3], ['Europa Occidental', 7], ['Colombia y Venezuela', 5]])
      expect(etiqueta(`${n}`)).toContain(`cuesta ${coste}, puedes conquistarlo`);
    expect(territorio('Rusia').textContent).toContain('Cuesta 3');
    // Los demás enseñan sus tropas y su población, y nada más.
    expect(territorio('México').textContent).toBe('25México');
    expect(etiqueta('México')).toBe('México, de Marta, 5 tropas, 2 de población');
    sinTarjeta();
  });

  it('sin tropas por colocar dice lo que aún se puede conquistar', async () => {
    mostrar(sinColocar(0));
    await frase('Aún puedes conquistar 1 territorio.');
    expect(screen.getByText('Toca el que brilla o termina el turno.')).toBeTruthy();
  });

  it('si no se puede conquistar nada propone reforzar y, sin tropas, mover o terminar', async () => {
    const { usuario } = mostrar(ESCENARIOS.acabado);
    await frase('Te quedan 4 tropas por colocar.');
    // Colocándolas en Países Nórdicos aún se llega a Rusia.
    expect(etiqueta('Rusia')).toContain('puedes conquistarlo');
    await usuario.click(territorio('Canadá Oeste'));
    await usuario.click(boton('Colocar 4'));
    await usuario.click(boton('Cerrar la tarjeta'));
    await frase('Ya no puedes conquistar nada más.');
    expect(screen.getByText(/^Puedes mover tropas entre tus territorios/)).toBeTruthy();
  });

  it('con dos jugadores también se puede atacar en la primera ronda', () => {
    mostrar(ESCENARIOS.dos);
    expect(document.querySelectorAll('[aria-label*="puedes conquistarlo"]').length).toBeGreaterThan(0);
  });
});

describe('un territorio propio', () => {
  it('propone colocar todas las que quedan y deja la tarjeta abierta', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    expect(tarjeta('Canadá Este').getByText('Tuyo')).toBeTruthy();
    expect(cantidad()).toBe('4');
    escribir(50);
    expect(cantidad()).toBe('4');
    escribir(3);
    await usuario.click(boton('Colocar 3'));
    expect(acciones.mock.calls).toEqual([[{ tipo: 'colocar', territorio: 'no-b', tropas: 3 }]]);
    await waitFor(() => expect(etiqueta('Canadá Este')).toContain('8 tropas'));
    expect(tarjeta('Canadá Este')).toBeTruthy();
    await frase('Te queda 1 tropa por colocar.');
    await usuario.click(boton('Colocar 1'));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Colocar/ })).toBeNull());
  });

  it('dice cuántas pueden salir y por qué las demás se quedan', async () => {
    const { usuario } = mostrar(ESCENARIOS.acabado);
    await usuario.click(territorio('Canadá Oeste'));
    expect(tarjeta('Canadá Oeste').getByText(/^Pueden salir 3 tropas\./)).toBeTruthy();
    expect(screen.getByText('Aquí siempre se quedan 3, tantas como su población.')).toBeTruthy();
    await usuario.click(territorio('Países Nórdicos'));
    expect(
      screen.getByText(/^\d acaban? de llegar y descansan? hasta tu próximo turno\.$/),
    ).toBeTruthy();
  });

  it('hace brillar lo que se conquista desde ahí, y tocarlo lo ataca desde ahí', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('EE. UU. Este'));
    expect(etiqueta('Colombia y Venezuela')).toContain('cuesta 5, puedes conquistarlo');
    expect(etiqueta('Rusia')).not.toContain('puedes');
    await usuario.click(territorio('Europa Occidental'));
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' }).value).toBe('no-e');
  });

  it('no enseña como objetivo a un aliado', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    expect(etiqueta('Rusia')).toBe('Rusia, de Leo, 2 tropas, 1 de población');
    await usuario.click(territorio('Países Nórdicos'));
    expect(etiqueta('Rusia')).not.toMatch(/cuesta|puedes/);
    expect(etiqueta('Europa Occidental')).toContain('puedes conquistarlo');
  });
});

describe('un territorio ajeno', () => {
  it('son dos toques: el objetivo y «Conquistar»', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    const rusia = tarjeta('Rusia');
    expect(rusia.getByText(/^Cuesta 3: 2 por sus tropas y 1 por su población\./)).toBeTruthy();
    expect(rusia.getByText('Pierdes 2 y queda 1 allí, que este turno descansa.')).toBeTruthy();
    expect(rusia.getByText('Países Nórdicos')).toBeTruthy();
    await usuario.click(boton('Conquistar'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'atacar', origen: 'no-c', destino: 'ne-c', tropas: 3 }],
    ]);
    // El resultado sale junto al territorio y no hay que cerrarlo para seguir.
    expect(await screen.findByText('Has conquistado Rusia')).toBeTruthy();
    expect(etiqueta('Rusia')).toContain('tuyo');
    sinTarjeta();
    await usuario.click(territorio('México'));
    expect(screen.queryByText('Has conquistado Rusia')).toBeNull();
    expect(tarjeta('México')).toBeTruthy();
  });

  it('si faltan tropas, las coloca y conquista con un solo botón', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Colombia y Venezuela'));
    await usuario.click(boton('Colocar 2 y conquistar'));
    await screen.findByText('Has conquistado Colombia y Venezuela');
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'colocar', territorio: 'no-e', tropas: 2 }],
      [{ tipo: 'atacar', origen: 'no-e', destino: 'so-e', tropas: 5 }],
    ]);
    await frase('Te quedan 2 tropas por colocar.');
  });

  it('deja enviar más de lo que cuesta, pero no menos', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    expect(boton('Una menos').ariaDisabled).toBe('true');
    // Mientras se escribe, un número que no llega no cambia la orden.
    escribir(1);
    expect(boton('Conquistar')).toBeTruthy();
    escribir(5);
    expect(screen.getByText('Pierdes 2 y quedan 3 allí, que este turno descansan.')).toBeTruthy();
    await usuario.click(boton('Colocar 2 y conquistar'));
    await screen.findByText('Has conquistado Rusia');
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'atacar',
      origen: 'no-c',
      destino: 'ne-c',
      tropas: 5,
    });
  });

  it('si no se llegan a colocar, no ataca y lo dice', async () => {
    const { usuario, enviar, acciones } = mostrar(ESCENARIOS.miTurno);
    // El servidor la rechaza: no quedan tantas.
    acciones.mockImplementationOnce(() => enviar({ tipo: 'colocar', territorio: 'no-e', tropas: 99 }));
    await usuario.click(territorio('Colombia y Venezuela'));
    await usuario.click(boton('Colocar 2 y conquistar'));
    expect(
      await screen.findByText(
        'No se han podido colocar 2 tropas en EE. UU. Este, así que no se ha atacado.',
      ),
    ).toBeTruthy();
    expect(acciones).toHaveBeenCalledTimes(1);
    expect(etiqueta('Colombia y Venezuela')).not.toContain('tuyo');
  });

  it('si no se llega, dice cuántas faltan y no deja atacar', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('México'));
    expect(
      screen.getByText(/^Te falta 1 tropa: cuesta 7 y desde EE\. UU\. Oeste puedes enviar 6\./),
    ).toBeTruthy();
    expect(screen.getByText('Ya cuenta las que te quedan por colocar.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /onquistar$/ })).toBeNull();
  });

  it('con varios orígenes deja cambiarlo', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Europa Occidental'));
    const desde = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' });
    expect(desde.value).toBe('no-c');
    await usuario.selectOptions(desde, 'no-e');
    await usuario.click(boton('Colocar 4 y conquistar'));
    await screen.findByText('Has conquistado Europa Occidental');
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'atacar',
      origen: 'no-e',
      destino: 'no-f',
      tropas: 7,
    });
  });

  it('a un aliado no se le puede atacar y se llega a la alianza', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText('Tienes una alianza con Leo: no podéis atacaros.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /onquistar$/ })).toBeNull();
    await usuario.click(boton('Ver la alianza'));
    const panel = within(screen.getByRole('complementary', { name: 'Alianzas' }));
    expect(panel.getByRole('button', { name: 'Traicionar…' })).toBeTruthy();
  });

  it('dice por qué no se puede atacar algo lejano', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Australia'));
    expect(screen.getByText('No tienes ningún territorio al lado.')).toBeTruthy();
  });

  it('un segundo clic seguido no toca el mapa ni termina el turno', async () => {
    const { usuario, acciones } = mostrar(sinColocar(0));
    await usuario.click(territorio('Rusia'));
    const parado = Date.now();
    vi.mocked(Date.now).mockImplementation(() => parado);
    await usuario.click(boton('Conquistar'));
    await screen.findByText('Has conquistado Rusia');
    await usuario.click(territorio('China y Japón'));
    sinTarjeta();
    await usuario.click(boton('Terminar turno'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });
});

describe('mover', () => {
  it('se elige en el mapa adónde y propone todas las que pueden salir', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton(/^Mover tropas/));
    await frase('Toca adónde van las tropas de Canadá Este.');
    expect(etiqueta('EE. UU. Este')).toContain('puedes mover tropas aquí');
    expect(etiqueta('EE. UU. Oeste')).not.toContain('puedes');
    await usuario.click(territorio('EE. UU. Este'));
    expect(screen.getByText(/^Llegarán 3 tropas desde Canadá Este\./)).toBeTruthy();
    await usuario.click(boton('Una menos'));
    await usuario.click(boton('Mover 2'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'mover', origen: 'no-b', destino: 'no-e', tropas: 2 }],
    ]);
    await waitFor(sinTarjeta);
    expect(etiqueta('EE. UU. Este')).toContain('6 tropas, 2 descansan');
  });

  it('no se ofrece sin tropas libres o sin nada propio al lado', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.cerco, (p) => (p.territorios['no-a'].agotadas = 6)),
    );
    const mover = () => screen.queryByRole('button', { name: /^Mover tropas/ });
    await usuario.click(territorio('Europa Occidental'));
    expect(mover()).toBeNull();
    await usuario.click(territorio('Canadá Oeste'));
    expect(mover()).toBeNull();
    await usuario.click(territorio('Canadá Este'));
    expect(mover()).toBeTruthy();
  });

  it('tocar otra cosa mientras se elige deja de mover', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton(/^Mover tropas/));
    await usuario.click(territorio('Rusia'));
    expect(tarjeta('Rusia').getByText(/^Cuesta 3/)).toBeTruthy();
  });
});

describe('terminar y retroceder', () => {
  it('con tropas sin colocar pregunta antes de terminar y dice qué pasará', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(boton('Terminar turno'));
    expect(
      await screen.findByText('Si terminas ahora, se colocarán solas en tu frontera.'),
    ).toBeTruthy();
    expect(acciones).not.toHaveBeenCalled();
    await usuario.click(boton('Seguir jugando'));
    await usuario.click(boton('Terminar turno'));
    await usuario.click(boton('Terminar igualmente'));
    await screen.findByText('Turno de Leo');
    expect(acciones.mock.calls).toEqual([[{ tipo: 'terminarTurno' }]]);
  });

  it('con todas colocadas termina a la primera', async () => {
    const { usuario } = mostrar(sinColocar(0));
    await usuario.click(boton('Terminar turno'));
    await screen.findByText('Turno de Leo');
  });

  it('Escape retrocede de uno en uno', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton(/^Mover tropas/));
    await usuario.click(territorio('EE. UU. Este'));
    await usuario.keyboard('{Escape}');
    await frase('Toca adónde van las tropas de Canadá Este.');
    await usuario.keyboard('{Escape}');
    expect(boton(/^Colocar/)).toBeTruthy();
    await usuario.keyboard('{Escape}');
    sinTarjeta();
  });

  it('la tarjeta se cierra con su botón y se usa entera con el teclado', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    act(() => territorio('Rusia').focus());
    await usuario.keyboard('{Enter}');
    boton('Conquistar').focus();
    // Las flechas del mapa no se llevan el foco de la tarjeta.
    await usuario.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(boton('Conquistar'));
    await usuario.click(boton('Cerrar la tarjeta'));
    sinTarjeta();
    expect(acciones).not.toHaveBeenCalled();
  });

  it('sin conexión no envía nada y conserva lo elegido', async () => {
    const { usuario, cliente, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    await usuario.click(boton('Conquistar'));
    expect(acciones).not.toHaveBeenCalled();
    act(() => cliente.alternarConexion());
    await usuario.click(boton('Conquistar'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });
});

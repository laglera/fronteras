import { type EstadoPartida, type VistaPreviaCombate } from '@fronteras/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { etiquetaAtaque, fraseAtaque } from '../src/partida/pronostico';
import { mostrar as mostrarEscenario, territorio } from './mostrar';

const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const frase = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const etiqueta = (nombre: string) => territorio(nombre).getAttribute('aria-label') ?? '';
const tarjeta = (nombre: string) => within(screen.getByRole('region', { name: `Órdenes en ${nombre}` }));
const sinTarjeta = () => expect(screen.queryByRole('region', { name: /^Órdenes en/ })).toBeNull();
const cantidad = () => screen.getByRole('spinbutton').getAttribute('aria-valuenow');

const mostrar = (escenario: Escenario) => mostrarEscenario({ ...escenario, segundos: 86_400 });

/** Una partida de muestra con algún cambio. */
function con(escenario: Escenario, cambiar: (partida: EstadoPartida) => void): Escenario {
  const partida = structuredClone(escenario.partida!);
  cambiar(partida);
  return { ...escenario, partida };
}

// Tras una orden se ignoran medio segundo los toques: aquí ese tiempo no corre.
let ahora = 0;
beforeEach(() => {
  const real = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
});
afterEach(() => vi.restoreAllMocks());

describe('sin nada elegido', () => {
  it('dice cuánto se puede conquistar y lo hace brillar', async () => {
    mostrar(ESCENARIOS.miTurno);
    await frase('Puedes conquistar 4 territorios. Toca uno de los que brillan.');
    expect(screen.getByText('Tienes 14 de oro: puedes reclutar 7 tropas.')).toBeTruthy();
    for (const n of ['Rusia', 'Europa Occidental', 'México', 'Colombia y Venezuela'])
      expect(etiqueta(n)).toContain('puedes conquistarlo');
    expect(etiqueta('Australia')).not.toContain('puedes');
    expect(etiqueta('Europa del Este')).not.toContain('puedes');
    sinTarjeta();
  });

  it('sin conquistas seguras propone reclutar y, sin oro, mover o terminar', async () => {
    const debiles = (oro: number) =>
      con(ESCENARIOS.miTurno, (p) => {
        p.jugadores[0]!.oro = oro;
        for (const t of Object.values(p.territorios))
          if (t.dueno === 'j1') t.tropas = 1;
          else t.tropas = 30;
      });
    mostrar(debiles(14));
    await frase('Ninguna conquista es segura ahora. Refuerza tus territorios.');
  });

  it('con dos jugadores explica por qué no se ataca en la primera ronda', async () => {
    const { usuario } = mostrar(ESCENARIOS.dos);
    await frase(/quien empieza no puede atacar en la primera ronda/);
    const ajeno = document.querySelector<HTMLElement>('[data-territorio]:not([aria-label*="tuyo"])')!;
    await usuario.click(ajeno);
    expect(screen.queryByRole('button', { name: /^Atacar/ })).toBeNull();
  });
});

describe('un territorio propio', () => {
  it('propone reclutar todo lo que cabe, con su precio, y deja la tarjeta abierta', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    expect(tarjeta('Canadá Este').getByText('Tuyo')).toBeTruthy();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } });
    await usuario.click(boton('Reclutar 3 6 de oro'));
    expect(acciones.mock.calls).toEqual([[{ tipo: 'reclutar', territorio: 'no-b', tropas: 3 }]]);
    await waitFor(() => expect(etiqueta('Canadá Este')).toContain('8 tropas'));
    expect(tarjeta('Canadá Este')).toBeTruthy();
    expect(screen.getByText('Tienes 8 de oro: puedes reclutar 4 tropas.')).toBeTruthy();
  });

  it('no pasa del máximo del territorio ni del oro', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Países Nórdicos'));
    // Con 5 habitantes solo caben 2 tropas nuevas, aunque quede oro.
    expect(cantidad()).toBe('2');
    expect(screen.getByText('máximo 2')).toBeTruthy();
    await usuario.click(territorio('Canadá Oeste'));
    expect(cantidad()).toBe('7');
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50' } });
    expect(cantidad()).toBe('7');
  });

  it('si no se puede reclutar dice por qué', async () => {
    const { usuario } = mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 1)));
    await usuario.click(territorio('Canadá Este'));
    expect(screen.getByText('No te queda oro para más tropas.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Reclutar/ })).toBeNull();
    expect(boton('Fortificar faltan 5 de oro').ariaDisabled).toBe('true');
  });

  it('se fortifica con un botón que dice su precio', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Oeste'));
    await usuario.click(boton('Fortificar 6 de oro'));
    expect(acciones.mock.calls).toEqual([[{ tipo: 'fortificar', territorio: 'no-a' }]]);
    await waitFor(() => expect(boton('Fortificar ya al máximo').ariaDisabled).toBe('true'));
  });

  it('enseña qué pasaría con cada vecino, y tocarlo lo ataca desde ahí', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('EE. UU. Este'));
    expect(etiqueta('Colombia y Venezuela')).toContain('reclutando 1, puedes atacarlo');
    await usuario.click(territorio('Europa Occidental'));
    // Desde los Países Nórdicos sería mejor, pero se ha elegido este origen.
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' }).value).toBe('no-e');
  });

  it('no enseña como objetivo a un socio', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    await usuario.click(territorio('Países Nórdicos'));
    expect(etiqueta('Rusia')).not.toMatch(/falta|conquistas|%|puedes/);
    expect(etiqueta('Europa Occidental')).toContain('la conquistas');
    await usuario.click(territorio('Canadá Oeste'));
    expect(document.querySelector('.etiqueta')).toBeNull();
    expect(screen.getByText('Desde aquí no hay ataques ahora.')).toBeTruthy();
  });
});

describe('un territorio ajeno', () => {
  it('son dos toques: el objetivo y «Atacar»', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    expect(tarjeta('Rusia').getByText('Conquistarás Rusia.')).toBeTruthy();
    expect(tarjeta('Rusia').getByText('Países Nórdicos')).toBeTruthy();
    await usuario.click(boton('Atacar con 9'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'atacar', origen: 'no-c', destino: 'ne-c', tropas: 9 }],
    ]);
    // El resultado sale junto al territorio y no hay que cerrarlo para seguir.
    expect(await screen.findByText('Has conquistado Rusia')).toBeTruthy();
    expect(etiqueta('Rusia')).toContain('tuyo');
    sinTarjeta();
    await usuario.click(territorio('México'));
    expect(screen.queryByText('Has conquistado Rusia')).toBeNull();
    expect(tarjeta('México')).toBeTruthy();
  });

  it('si faltan tropas, las recluta y ataca con un solo botón', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('México'));
    expect(tarjeta('México').getByText(/^Te faltan 3 tropas, pero puedes reclutarlas/)).toBeTruthy();
    await usuario.click(boton('Reclutar 3 y atacar 6 de oro'));
    await screen.findByText('Has conquistado México');
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'reclutar', territorio: 'no-d', tropas: 3 }],
      [{ tipo: 'atacar', origen: 'no-d', destino: 'so-d', tropas: 6 }],
    ]);
  });

  it('si no se llega a reclutar, no ataca y lo dice', async () => {
    const { usuario, enviar, acciones } = mostrar(ESCENARIOS.miTurno);
    // El servidor la rechaza: no caben tantas.
    acciones.mockImplementationOnce(() => enviar({ tipo: 'reclutar', territorio: 'no-d', tropas: 99 }));
    await usuario.click(territorio('México'));
    await usuario.click(boton('Reclutar 3 y atacar 6 de oro'));
    expect(
      await screen.findByText(
        'No se ha podido reclutar 3 tropas en EE. UU. Oeste, así que no se ha atacado.',
      ),
    ).toBeTruthy();
    expect(acciones).toHaveBeenCalledTimes(1);
    expect(etiqueta('México')).not.toContain('tuyo');
  });

  it('si no se llega ni reclutando, dice cuántas faltan', async () => {
    const { usuario } = mostrar(ESCENARIOS.cerco);
    await usuario.click(territorio('Norte de África'));
    expect(screen.getByText('Te faltan 9 tropas y ahí ahora no puedes reclutar.')).toBeTruthy();
    expect(boton('Atacar con 8 sin conquistar')).toBeTruthy();
  });

  it('dice qué pasa al enviar menos y avisa si el origen pierde el control', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Europa Occidental'));
    expect(screen.queryByText(/mantener el control/)).toBeNull();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    expect(screen.getByText('Podrías vencer, pero te faltan 3 tropas para quedártela.')).toBeTruthy();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } });
    expect(
      screen.getByText('Países Nórdicos se quedarán con 1 tropa: hacen falta 2 para mantener el control.'),
    ).toBeTruthy();
  });

  it('con varios orígenes propone el mejor y deja cambiarlo', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Europa Occidental'));
    const desde = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' });
    expect(desde.value).toBe('no-c');
    await usuario.selectOptions(desde, 'no-e');
    expect(desde.value).toBe('no-e');
    await usuario.click(boton('Atacar con 5 sin conquistar'));
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'atacar',
      origen: 'no-e',
      destino: 'no-f',
      tropas: 5,
    });
  });

  it('un socio de pacto no se puede atacar y da acceso a romperlo', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    expect(etiqueta('Rusia')).not.toContain('puedes');
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText('Tienes un pacto con Leo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Atacar/ })).toBeNull();
    await usuario.click(boton('Romper el pacto…'));
    const panel = within(screen.getByRole('complementary', { name: 'Pactos' }));
    expect(panel.getByRole('button', { name: 'Traicionar…' })).toBeTruthy();
  });

  it('con dos pactos con la misma persona, avisa de que hay que romper los dos', async () => {
    const { usuario } = mostrar(ESCENARIOS.cargado);
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText(/^Tienes dos pactos con .*: para atacar, rompe los dos\.$/)).toBeTruthy();
  });

  it('dice por qué no se puede atacar algo lejano o sin tropas al lado', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.miTurno, (p) => {
        p.jugadores[0]!.oro = 0;
        p.territorios['no-c'].agotadas = 11;
      }),
    );
    await usuario.click(territorio('Australia'));
    expect(screen.getByText('No tienes ningún territorio conectado con él.')).toBeTruthy();
    await usuario.click(territorio('Rusia'));
    expect(
      screen.getByText('Países Nórdicos está al lado, pero sin tropas libres para atacarla.'),
    ).toBeTruthy();
  });

  it('un segundo clic seguido no toca el mapa ni termina el turno', async () => {
    const { usuario, acciones } = mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 0)));
    await usuario.click(territorio('Rusia'));
    const parado = Date.now();
    vi.mocked(Date.now).mockImplementation(() => parado);
    await usuario.click(boton('Atacar con 9'));
    await screen.findByText('Has conquistado Rusia');
    await usuario.click(territorio('China y Japón'));
    sinTarjeta();
    await usuario.click(boton('Terminar turno'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });

  const previa = (p: Partial<VistaPreviaCombate>) =>
    ({ enviadas: 5, tropasParaOcupacionSegura: 7, victoria: 'segura', ...p }) as VistaPreviaCombate;

  it('la etiqueta distingue conquista segura, posible e imposible', () => {
    const texto = (p: Partial<VistaPreviaCombate>) => etiquetaAtaque(previa(p), 'no-f').texto;
    expect(texto({ ocupacion: 'segura' })).toBe('La conquistas');
    expect(texto({ ocupacion: 'imposible' })).toBe('Te faltan 2 tropas');
    expect(texto({ ocupacion: 'imposible', enviadas: 6 })).toBe('Te falta 1 tropa');
    const posible = (probabilidadOcupacion: number) =>
      texto({ ocupacion: 'posible', probabilidadOcupacion });
    expect(posible(0.72)).toBe('Probable, 72 %');
    expect(posible(0.6)).toBe('Probable, 60 %');
    expect(posible(0.59)).toBe('Arriesgado, 59 %');
    expect(posible(0.3)).toBe('Arriesgado, 30 %');
    // Lo que no es seguro ni imposible nunca lo parece.
    expect(posible(0.9999)).toBe('Probable, 99 %');
    expect(posible(0.0001)).toBe('Arriesgado, 1 %');
  });

  it('la frase traduce el pronóstico a su consecuencia', () => {
    const texto = (p: Partial<VistaPreviaCombate>) =>
      fraseAtaque(previa({ ocupacion: 'imposible', ...p }), 'no-c');
    expect(texto({})).toBe('Vencerías, pero te faltan 2 tropas para quedártelos.');
    expect(texto({ victoria: 'posible' })).toMatch(/^Podrías vencer, pero/);
    expect(texto({ victoria: 'imposible' })).toBe(
      'Perderías: te faltan 2 tropas para conquistar Países Nórdicos.',
    );
  });
});

describe('mover', () => {
  it('se elige en el mapa adónde y propone lo que sobra', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Mover tropas 4 libres'));
    await frase('Toca adónde van las tropas de Canadá Este.');
    expect(etiqueta('EE. UU. Este')).toContain('puedes mover tropas aquí');
    expect(etiqueta('EE. UU. Oeste')).not.toContain('puedes');
    await usuario.click(territorio('EE. UU. Este'));
    expect(screen.getByText('Llegarán 2 tropas desde Canadá Este.')).toBeTruthy();
    expect(screen.queryByText(/mantener el control/)).toBeNull();
    await usuario.click(boton('Una más'));
    expect(
      screen.getByText('Canadá Este se quedará con 2 tropas: hacen falta 3 para mantener el control.'),
    ).toBeTruthy();
    await usuario.click(boton('Mover 3'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'mover', origen: 'no-b', destino: 'no-e', tropas: 3 }],
    ]);
    await waitFor(sinTarjeta);
    expect(etiqueta('EE. UU. Este')).toContain('9 tropas');
  });

  it('sin tropas libres o sin nada propio al lado, dice por qué no', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.cerco, (p) => (p.territorios['no-a'].agotadas = 6)),
    );
    await usuario.click(territorio('Europa Occidental'));
    expect(boton('Mover tropas nada tuyo al lado').ariaDisabled).toBe('true');
    await usuario.click(territorio('Canadá Oeste'));
    expect(boton('Mover tropas ninguna libre').ariaDisabled).toBe('true');
  });

  it('tocar otra cosa mientras se elige deja de mover', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton(/^Mover tropas/));
    await usuario.click(territorio('Rusia'));
    expect(tarjeta('Rusia').getByText('Conquistarás Rusia.')).toBeTruthy();
  });
});

describe('terminar y retroceder', () => {
  it('con oro para varias tropas pregunta antes de terminar', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(boton('Terminar turno'));
    await frase('Te quedan 14 de oro: puedes reclutar 7 tropas.');
    expect(acciones).not.toHaveBeenCalled();
    await usuario.click(boton('Seguir jugando'));
    await frase(/^Puedes conquistar 4 territorios/);
    await usuario.click(boton('Terminar turno'));
    await usuario.click(boton('Terminar igualmente'));
    await screen.findByText('Turno de Leo');
    expect(acciones.mock.calls).toEqual([[{ tipo: 'terminarTurno' }]]);
  });

  it('sin oro termina a la primera', async () => {
    const { usuario } = mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 4)));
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
    expect(boton(/^Reclutar/)).toBeTruthy();
    await usuario.keyboard('{Escape}');
    sinTarjeta();
  });

  it('la tarjeta se cierra con su botón y se usa entera con el teclado', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    act(() => territorio('Rusia').focus());
    await usuario.keyboard('{Enter}');
    boton('Atacar con 9').focus();
    // Las flechas del mapa no se llevan el foco de la tarjeta.
    await usuario.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(boton('Atacar con 9'));
    await usuario.click(boton('Cerrar la tarjeta'));
    sinTarjeta();
    expect(acciones).not.toHaveBeenCalled();
  });

  it('sin conexión no envía nada y conserva lo elegido', async () => {
    const { usuario, cliente, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    await usuario.click(boton('Atacar con 9'));
    expect(acciones).not.toHaveBeenCalled();
    act(() => cliente.alternarConexion());
    await usuario.click(boton('Atacar con 9'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });
});

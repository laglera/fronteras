import type { EstadoPartida } from '@fronteras/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { mostrar as mostrarEscenario, territorio } from './mostrar';

const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const frase = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const etiqueta = (nombre: string) => territorio(nombre).getAttribute('aria-label') ?? '';
const rueda = (nombre: string) => within(screen.getByRole('group', { name: `Qué hacer en ${nombre}` }));
const sinRueda = () => expect(screen.queryByRole('group', { name: /^Qué hacer en/ })).toBeNull();
/** Lo que se puede y lo que está apagado en la rueda. */
const opciones = () =>
  [...document.querySelectorAll('.sector')].map(
    (o) => `${o.textContent.trim()}${o.ariaDisabled === 'true' ? ' (apagado)' : ''}`,
  );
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
const sinReforzar = (n: number) =>
  con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.tropasNuevas = n));

// Tras una orden se ignoran medio segundo los toques: aquí ese tiempo no corre.
let ahora = 0;
beforeEach(() => {
  const real = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
});
afterEach(() => vi.restoreAllMocks());

describe('sin nada elegido', () => {
  it('dice cuántas tropas nuevas hay, de dónde salen y qué se puede conquistar', async () => {
    mostrar(ESCENARIOS.miTurno);
    await frase('Tropas nuevas: 4');
    expect(screen.getByText(/^\+4: 4 por tus \d+ puntos de terreno \(1 cada 4\)\. Ya puedes conquistar los 4 que brillan/)).toBeTruthy();
    for (const nombre of ['Canadá Este', 'Magreb', 'China', 'Islas Británicas'])
      expect(etiqueta(nombre)).toContain('puedes conquistarlo');
    // Un solo número por territorio: sus tropas.
    expect(territorio('Canadá Este').textContent).toBe('2CanadáEste');
    expect(etiqueta('Japón y Corea')).toBe('Japón y Corea, de Marta, 5 tropas');
    sinRueda();
  });

  it('dice qué continente está casi completo', async () => {
    mostrar({ ...ESCENARIOS.miTurno, eventos: [] });
    await frase('Tropas nuevas: 4');
    expect(
      screen.getByText(/^Te falta Islas Británicas para tener Europa entera: \+5 en cada turno\./),
    ).toBeTruthy();
  });

  it('sin tropas nuevas dice lo que aún se puede conquistar', async () => {
    mostrar(sinReforzar(0));
    await frase('Aún puedes conquistar 1 territorio.');
    expect(screen.getByText(/^Ya puedes conquistar el que brilla: tócalo, o termina/)).toBeTruthy();
  });

  it('cuando ya no se puede conquistar nada propone mover o terminar', async () => {
    const { usuario } = mostrar(ESCENARIOS.acabado);
    await usuario.click(territorio('Europa Central'));
    await usuario.click(boton('Reforzar'));
    await usuario.click(boton('Reforzar 4'));
    await frase('Ya no puedes conquistar nada más.');
    expect(screen.getByText(/^Puedes mover tropas entre tus territorios/)).toBeTruthy();
  });

  it('con dos jugadores también se puede atacar en la primera ronda', () => {
    mostrar(ESCENARIOS.dos);
    expect(document.querySelectorAll('[aria-label*="puedes conquistarlo"]').length).toBeGreaterThan(0);
  });
});

describe('la rueda de un territorio propio', () => {
  it('tiene Atacar, Mover y Reforzar, y propone reforzar con todas', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('España y Francia'));
    expect(opciones()).toEqual(['Atacar', 'Mover', 'Reforzar']);
    expect(screen.getByText(/^terreno pequeño/)).toBeTruthy();
    expect(screen.getByText(/^Europa \(\+5\)/)).toBeTruthy();
    await usuario.click(boton('Reforzar'));
    expect(cantidad()).toBe('4');
    escribir(50);
    expect(cantidad()).toBe('4');
    escribir(3);
    await usuario.click(boton('Reforzar 3'));
    expect(acciones.mock.calls).toEqual([[{ tipo: 'reforzar', territorio: 'espana-y-francia', tropas: 3 }]]);
    await waitFor(() => expect(etiqueta('España y Francia')).toContain('7 tropas'));
    // Cumplida la orden, la rueda deja ver el mapa.
    sinRueda();
    await frase('Tropas nuevas: 1');
    await usuario.click(territorio('España y Francia'));
    await usuario.click(boton('Reforzar'));
    await usuario.click(boton('Reforzar 1'));
    await waitFor(sinRueda);
    await usuario.click(territorio('España y Francia'));
    expect(opciones()[2]).toBe('Reforzar (apagado)');
  });

  it('lo que no se puede está apagado y al tocarlo dice por qué', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.acabado);
    await usuario.click(territorio('Groenlandia'));
    expect(opciones()).toContain('Mover (apagado)');
    await usuario.click(boton('Mover'));
    expect(screen.getByText(/descansan? hasta tu próximo turno/, { selector: '.nota' })).toBeTruthy();
    await usuario.click(territorio('Europa Central'));
    await usuario.click(boton('Atacar'));
    expect(
      screen.getByText('Todo lo que hay al lado es tuyo.', { selector: '.nota' }),
    ).toBeTruthy();
    expect(acciones).not.toHaveBeenCalled();
  });

  it('«Atacar» deja elegir a quién, y también vale tocarlo directamente', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('España y Francia'));
    await usuario.click(boton('Atacar'));
    await frase('Toca qué quieres conquistar desde España y Francia.');
    sinRueda();
    expect(etiqueta('Islas Británicas')).toContain('puedes conquistarlo');
    expect(etiqueta('Canadá Este')).not.toContain('puedes');
    await usuario.click(territorio('Magreb'));
    const desde = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' }).value;
    expect(desde()).toBe('espana-y-francia');
    await usuario.keyboard('{Escape}');
    await usuario.click(territorio('España y Francia'));
    await usuario.click(territorio('Magreb'));
    expect(desde()).toBe('espana-y-francia');
  });

  it('no enseña como objetivo a un aliado', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    expect(etiqueta('Canadá Este')).toBe('Canadá Este, de Leo, 2 tropas');
    await usuario.click(territorio('España y Francia'));
    expect(etiqueta('Islas Británicas')).not.toContain('puedes');
    expect(etiqueta('Magreb')).toContain('puedes conquistarlo');
  });
});

describe('la rueda de un territorio ajeno', () => {
  it('son dos toques: el objetivo y «Conquistar»', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    expect(opciones()).toEqual(['Conquistar 3 tropas', 'Proponer alianza']);
    await frase('Canadá Este');
    expect(screen.getByText('Desde Groenlandia: pierdes 2 tropas y queda 1 allí.')).toBeTruthy();
    await usuario.click(boton('Conquistar 3 tropas'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'atacar', origen: 'groenlandia', destino: 'canada-este', tropas: 3 }],
    ]);
    // El resultado sale junto al territorio y no hay que cerrarlo para seguir.
    expect(await screen.findByText('Has conquistado Canadá Este')).toBeTruthy();
    expect(etiqueta('Canadá Este')).toContain('tuyo');
    sinRueda();
    await usuario.click(territorio('Islas Británicas'));
    expect(screen.queryByText('Has conquistado Canadá Este')).toBeNull();
    expect(rueda('Islas Británicas')).toBeTruthy();
  });

  it('un neutral solo se puede conquistar', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Magreb'));
    expect(opciones()).toEqual(['Reforzar 3 y conquistar']);
  });

  it('avisa de que se completa un continente, antes y después', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Islas Británicas'));
    expect(
      screen.getByText(
        'Desde España y Francia: pierdes 3 tropas y queda 1 allí. Europa será tuya: +5 en cada turno.',
      ),
    ).toBeTruthy();
    // Si faltan tropas y llegan con las nuevas, basta un botón.
    await usuario.click(boton('Reforzar 1 y conquistar'));
    await screen.findByText('Has conquistado Islas Británicas');
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'reforzar', territorio: 'espana-y-francia', tropas: 1 }],
      [{ tipo: 'atacar', origen: 'espana-y-francia', destino: 'islas-britanicas', tropas: 4 }],
    ]);
    expect(
      screen.getByText('Pierdes 3 tropas. Queda 1 allí. ¡Europa es tuya! +5 en cada turno.'),
    ).toBeTruthy();
    await frase('Tropas nuevas: 3');
  });

  it('deja enviar más de lo que cuesta, pero no menos', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Enviar más'));
    expect(cantidad()).toBe('3');
    expect(opciones()).toEqual(['Una menos (apagado)', 'Una más', 'Conquistar']);
    // Mientras se escribe, un número que no llega no cambia la orden.
    escribir(1);
    expect(boton('Conquistar')).toBeTruthy();
    escribir(5);
    expect(screen.getByText('Desde Groenlandia: pierdes 2 tropas y quedan 3 allí.')).toBeTruthy();
    await usuario.click(boton('Reforzar 2 y conquistar'));
    await screen.findByText('Has conquistado Canadá Este');
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'atacar',
      origen: 'groenlandia',
      destino: 'canada-este',
      tropas: 5,
    });
  });

  it('si no se llega a reforzar, no ataca y lo dice', async () => {
    const { usuario, enviar, acciones } = mostrar(ESCENARIOS.miTurno);
    // El servidor la rechaza: no quedan tantas.
    acciones.mockImplementationOnce(() => enviar({ tipo: 'reforzar', territorio: 'siberia', tropas: 99 }));
    await usuario.click(territorio('China'));
    await usuario.click(boton('Reforzar 1 y conquistar'));
    expect(
      await screen.findByText(
        'No se ha podido reforzar Siberia con 1 tropa, así que no se ha atacado.',
      ),
    ).toBeTruthy();
    expect(acciones).toHaveBeenCalledTimes(1);
    expect(etiqueta('China')).not.toContain('tuyo');
  });

  it('si no se llega, dice cuántas faltan y no deja atacar', async () => {
    const { usuario, acciones } = mostrar(
      con(ESCENARIOS.miTurno, (p) => (p.territorios['islas-britanicas'].tropas = 9)),
    );
    await usuario.click(territorio('Islas Británicas'));
    expect(opciones()[0]).toBe('Conquistar 10 tropas (apagado)');
    await usuario.click(boton('Conquistar 10 tropas'));
    expect(
      screen.getByText('Te faltan 3 tropas: cuesta 10 y desde España y Francia puedes enviar 7.'),
    ).toBeTruthy();
    expect(acciones).not.toHaveBeenCalled();
  });

  it('con varios orígenes deja cambiarlo', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Magreb'));
    const desde = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Desde' });
    expect(desde.value).toBe('egipto-y-libia');
    await usuario.selectOptions(desde, 'espana-y-francia');
    await usuario.click(boton('Reforzar 3 y conquistar'));
    await screen.findByText('Has conquistado Magreb');
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'atacar',
      origen: 'espana-y-francia',
      destino: 'magreb',
      tropas: 6,
    });
  });

  it('a un aliado no se le puede atacar, pero sí traicionar, y antes se pregunta', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.socio);
    await usuario.click(territorio('Canadá Este'));
    expect(opciones()).toEqual(['Conquistar 3 tropas (apagado)', 'Traicionar']);
    await usuario.click(boton('Conquistar 3 tropas'));
    expect(screen.getByText('Tienes una alianza con Leo: no podéis atacaros.')).toBeTruthy();
    await usuario.click(boton('Traicionar'));
    const dialogo = within(screen.getByRole('dialog', { name: '¿Traicionar a Leo?' }));
    expect(diplomacia).not.toHaveBeenCalled();
    await usuario.click(dialogo.getByRole('button', { name: 'Traicionar' }));
    expect(diplomacia.mock.calls).toEqual([[{ tipo: 'traicionar', pactoId: 'p1' }]]);
  });

  it('desde ella se propone una alianza y se acepta la que ha llegado', async () => {
    const { usuario, diplomacia } = mostrar(ESCENARIOS.propuestas);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Proponer alianza'));
    await screen.findByRole('button', { name: 'Alianza propuesta' });
    await usuario.click(territorio('Japón y Corea'));
    await usuario.click(boton('Aceptar alianza'));
    expect(diplomacia.mock.calls).toEqual([
      [{ tipo: 'proponer', para: 'j2' }],
      [{ tipo: 'responder', propuestaId: 'q1', aceptar: true }],
    ]);
  });

  it('dice por qué no se puede atacar algo lejano', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Australia'));
    await usuario.click(boton('Conquistar 9 tropas'));
    expect(screen.getByText('No tienes ningún territorio al lado.')).toBeTruthy();
  });

  it('un segundo clic seguido no toca el mapa ni termina el turno', async () => {
    const { usuario, acciones } = mostrar(sinReforzar(0));
    await usuario.click(territorio('Canadá Este'));
    const parado = Date.now();
    vi.mocked(Date.now).mockImplementation(() => parado);
    await usuario.click(boton(/^Conquistar/));
    await screen.findByText('Has conquistado Canadá Este');
    await usuario.click(territorio('Magreb'));
    sinRueda();
    await usuario.click(boton('Terminar turno'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });
});

describe('mover', () => {
  it('se elige en el mapa adónde y propone todas las que pueden salir', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    await usuario.click(boton('Mover'));
    await frase('Toca adónde van las tropas de Rusia.');
    expect(etiqueta('Ucrania y Balcanes')).toContain('puedes mover tropas aquí');
    expect(etiqueta('España y Francia')).not.toContain('puedes');
    await usuario.click(territorio('Ucrania y Balcanes'));
    expect(screen.getByText(/^Al llegar descansan/)).toBeTruthy();
    expect(cantidad()).toBe('4');
    await usuario.click(boton('Una menos'));
    await usuario.click(boton('Mover 3'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'mover', origen: 'rusia', destino: 'ucrania-y-balcanes', tropas: 3 }],
    ]);
    await waitFor(sinRueda);
    expect(etiqueta('Ucrania y Balcanes')).toContain('7 tropas, 3 descansan');
  });

  it('tocar otra cosa mientras se elige deja de mover', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    await usuario.click(boton('Mover'));
    await usuario.click(territorio('Canadá Este'));
    expect(rueda('Canadá Este').getByRole('button', { name: 'Conquistar 3 tropas' })).toBeTruthy();
  });
});

describe('terminar y cerrar', () => {
  it('con tropas nuevas por usar pregunta antes de terminar y dice qué pasará', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(boton('Terminar turno'));
    expect(await screen.findByText('Si terminas ahora, irán solas a tu frontera.')).toBeTruthy();
    expect(acciones).not.toHaveBeenCalled();
    await usuario.click(boton('Seguir jugando'));
    await usuario.click(boton('Terminar turno'));
    await usuario.click(boton('Terminar igualmente'));
    await screen.findByText('Turno de Leo');
    expect(acciones.mock.calls).toEqual([[{ tipo: 'terminarTurno' }]]);
  });

  it('sin tropas nuevas termina a la primera', async () => {
    const { usuario } = mostrar(sinReforzar(0));
    await usuario.click(boton('Terminar turno'));
    await screen.findByText('Turno de Leo');
  });

  it('se cierra tocando fuera o el mismo territorio', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Magreb'));
    expect(rueda('Magreb')).toBeTruthy();
    await usuario.click(screen.getByRole('group', { name: 'Mapa del mundo' }));
    sinRueda();
    await usuario.click(territorio('Magreb'));
    await usuario.click(territorio('Magreb'));
    sinRueda();
  });

  it('el centro es el territorio: tocarlo también la cierra', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Cerrar: 2 tropas en Canadá Este'));
    sinRueda();
  });

  it('el segundo toque de un doble clic no pulsa lo que acaba de aparecer debajo', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('España y Francia'));
    const parado = Date.now();
    vi.mocked(Date.now).mockImplementation(() => parado);
    await usuario.click(boton('Reforzar'));
    await usuario.click(boton('Reforzar 4'));
    expect(acciones).not.toHaveBeenCalled();
    vi.mocked(Date.now).mockImplementation(() => parado + 600);
    await usuario.click(boton('Reforzar 4'));
    expect(acciones).toHaveBeenCalledTimes(1);
  });

  it('Escape deja de elegir cuántas y vuelve al precio', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Enviar más'));
    await usuario.click(boton('Una más'));
    await usuario.keyboard('{Escape}');
    expect(opciones()).toEqual(['Conquistar 3 tropas', 'Proponer alianza']);
  });

  it('Escape y «Volver» retroceden de uno en uno', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    await usuario.click(boton('Mover'));
    await usuario.click(territorio('Ucrania y Balcanes'));
    await usuario.keyboard('{Escape}');
    await frase('Toca adónde van las tropas de Rusia.');
    await usuario.click(boton('Volver'));
    expect(rueda('Rusia')).toBeTruthy();
    await usuario.keyboard('{Escape}');
    sinRueda();
  });

  it('se usa entera con el teclado y al cerrarla el foco vuelve al territorio', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    act(() => territorio('Rusia').focus());
    await usuario.keyboard('{Enter}');
    expect(document.activeElement).toBe(boton('Atacar'));
    // Las flechas van de una orden a otra y no mueven el mapa.
    await usuario.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}');
    expect(document.activeElement).toBe(boton('Atacar'));
    await usuario.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(boton('Reforzar'));
    await usuario.keyboard('{Enter}');
    expect(document.activeElement).toBe(boton('Reforzar 4'));
    await usuario.keyboard('{Escape}{Escape}');
    sinRueda();
    expect(document.activeElement).toBe(territorio('Rusia'));
    expect(acciones).not.toHaveBeenCalled();
  });

  it('sin conexión no envía nada y conserva lo elegido', async () => {
    const { usuario, cliente, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    await usuario.click(boton(/^Conquistar/));
    expect(acciones).not.toHaveBeenCalled();
    act(() => cliente.alternarConexion());
    await usuario.click(boton(/^Conquistar/));
    expect(acciones).toHaveBeenCalledTimes(1);
  });
});

it('en el turno de otra persona la rueda se abre, pero solo se puede negociar', async () => {
  const { usuario } = mostrar(ESCENARIOS.turnoAjeno);
  await usuario.click(territorio('Rusia'));
  expect(opciones()).toEqual(['Atacar (apagado)', 'Mover (apagado)', 'Reforzar (apagado)']);
  await usuario.click(boton('Mover'));
  expect(screen.getByText('No es tu turno.')).toBeTruthy();
  await usuario.click(territorio('Japón y Corea'));
  expect(opciones()).toEqual(['Conquistar 6 tropas (apagado)', 'Proponer alianza']);
});

import { BALANCE, MAPA, type EstadoPartida, type VistaPreviaCombate } from '@fronteras/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS, type Escenario } from '../src/demo/escenarios';
import { etiquetaAtaque, fraseAtaque } from '../src/partida/pronostico';
import { mostrar as mostrarEscenario, territorio } from './mostrar';

const boton = (name: string | RegExp) => screen.getByRole('button', { name });
const frase = (name: string | RegExp) => screen.findByRole('heading', { name });
const etiqueta = (nombre: string) => territorio(nombre).getAttribute('aria-label') ?? '';

/** Con tiempo de sobra: al agotarse se recluta solo lo marcado. */
const mostrar = (escenario: Escenario) => mostrarEscenario({ ...escenario, segundos: 86_400 });

/** Una partida de muestra con algún cambio. */
function con(escenario: Escenario, cambiar: (partida: EstadoPartida) => void): Escenario {
  const partida = structuredClone(escenario.partida!);
  cambiar(partida);
  return { ...escenario, partida };
}

// Los botones que cambian de función ignoran medio segundo los toques: aquí ese tiempo no corre.
let ahora = 0;
beforeEach(() => {
  const real = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => real() + (ahora += 1_000));
});
afterEach(() => vi.restoreAllMocks());

describe('reclutar', () => {
  it('suma con cada toque y envía una sola acción por territorio', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await frase('Puedes reclutar 7 tropas. Toca tus territorios.');
    for (const n of ['Canadá Este', 'Canadá Este', 'Canadá Oeste', 'Canadá Este'])
      await usuario.click(territorio(n));
    await frase('Puedes reclutar 3 tropas más.');
    expect(etiqueta('Canadá Este')).toContain('3 tropas marcadas');
    expect(acciones).not.toHaveBeenCalled();

    await usuario.click(boton('Reclutar 4 e ir a atacar'));
    await frase('Elige desde dónde atacas.');
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'reclutar', territorio: 'no-b', tropas: 3 }],
      [{ tipo: 'reclutar', territorio: 'no-a', tropas: 1 }],
    ]);
    expect(etiqueta('Canadá Este')).toContain('8 tropas');
    expect(etiqueta('Canadá Este')).not.toContain('marcadas');
  });

  it('no pasa del oro del borrador entero ni del máximo de cada territorio', async () => {
    const { usuario } = mostrar(ESCENARIOS.miTurno);
    for (let i = 0; i < 4; i++) await usuario.click(territorio('Países Nórdicos'));
    // Con 5 habitantes solo caben 2 tropas nuevas, aunque quede oro.
    expect(etiqueta('Países Nórdicos')).toContain('2 tropas marcadas');
    expect(screen.getByText('Tope de este turno: la mitad de su población.')).toBeTruthy();
    expect(screen.getByText('+2 de 2 posibles')).toBeTruthy();
    for (let i = 0; i < 9; i++) await usuario.click(territorio('Canadá Oeste'));
    expect(etiqueta('Canadá Oeste')).toContain('5 tropas marcadas');
    expect(screen.getByText(/No te queda oro/)).toBeTruthy();
    await frase('7 tropas marcadas: sin oro para más.');

    await usuario.click(boton('Quitar una tropa de Canadá Oeste'));
    await frase('Puedes reclutar 1 tropa más.');
    await usuario.click(boton('Deshacer todo'));
    await frase('Puedes reclutar 7 tropas. Toca tus territorios.');
  });

  it('cuenta lo que de verdad queda si limitan los territorios y no el oro', async () => {
    mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 500)));
    await frase('Puedes reclutar 19 tropas. Toca tus territorios.');
  });

  it('distingue el tope de cada territorio de la falta de oro también en el titular', async () => {
    const { usuario } = mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 500)));
    for (const n of ['Canadá Oeste', 'Canadá Este', 'Países Nórdicos', 'EE. UU. Oeste', 'EE. UU. Este'])
      for (let i = 0; i < 8; i++) await usuario.click(territorio(n));
    await frase('19 tropas marcadas: ya no caben más.');
  });

  it('enseña los objetivos del territorio tocado y los recalcula con cada toque', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.miTurno, (p) => {
        p.territorios['no-c'].tropas = 2;
        p.territorios['no-c'].poblacion = 16;
      }),
    );
    expect(etiqueta('Rusia')).not.toMatch(/falta|conquistas|%/);
    const vistas: string[] = [];
    for (let i = 0; i < 7; i++) {
      await usuario.click(territorio('Países Nórdicos'));
      vistas.push(/te faltan? \d+ tropas?|probable|arriesgado|la conquistas/.exec(etiqueta('Rusia'))?.[0] ?? '');
      // Informan, pero no se pueden tocar para atacar todavía.
      expect(territorio('Rusia').dataset.activo).toBeUndefined();
    }
    expect(vistas[0]).toMatch(/^te faltan/);
    expect(vistas[6]).toBe('la conquistas');
    // Al deshacer desaparecen con lo marcado.
    await usuario.click(boton('Deshacer todo'));
    expect(etiqueta('Rusia')).not.toMatch(/falta|conquistas|%/);
  });

  it('no enseña como objetivo a un socio ni nada si no se puede atacar', async () => {
    const { usuario } = mostrar(ESCENARIOS.socio);
    await usuario.click(territorio('Países Nórdicos'));
    expect(etiqueta('Rusia')).not.toMatch(/falta|conquistas|%/);
    expect(etiqueta('Europa Occidental')).toMatch(/falta|conquistas|%/);
    await usuario.click(territorio('Canadá Oeste'));
    expect(document.querySelector('.etiqueta')).toBeNull();
  });

  it('el aviso de control, el oro y la comida cuentan lo marcado', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.cerco, (p) => (p.territorios['no-b'].poblacion = 12)),
    );
    const recurso = (nombre: string) => screen.getByText(nombre).parentElement!.textContent;
    expect(recurso('Oro')).toMatch(/^Oro14 /);
    expect(etiqueta('Canadá Este')).toContain('faltan 2 tropas para controlarlo');
    await usuario.click(territorio('Canadá Este'));
    expect(etiqueta('Canadá Este')).toContain('falta 1 tropa para controlarlo');
    expect(recurso('Oro')).toMatch(/^Oro12 /);
    await usuario.click(territorio('Canadá Este'));
    expect(etiqueta('Canadá Este')).not.toContain('para controlarlo');
    expect(recurso('Oro')).toMatch(/^Oro10 /);
    await usuario.click(boton('Quitar una tropa de Canadá Este'));
    expect(etiqueta('Canadá Este')).toContain('falta 1 tropa para controlarlo');
  });

  it('avisa de que faltará comida en cuanto lo marcado lo provoca', async () => {
    const HAMBRE = 'Te faltará comida: perderás tropas y lealtad.';
    const { usuario } = mostrar(
      con(ESCENARIOS.miTurno, (p) => {
        p.jugadores[0]!.comida = 0;
        // Lo que producen los cinco territorios da justo para estas tropas.
        const mios = Object.values(p.territorios).filter((t) => t.dueno === 'j1');
        const produce = mios.reduce((n, t) => n + BALANCE.terreno[MAPA[t.id].terreno].comida, 0);
        mios.forEach((t) => (t.tropas = 4));
        p.territorios['no-a'].tropas += 2 * produce - 20;
      }),
    );
    expect(screen.queryByText(HAMBRE)).toBeNull();
    await usuario.click(territorio('Canadá Este'));
    expect(screen.getByText(HAMBRE)).toBeTruthy();
    await usuario.click(boton('Quitar una tropa de Canadá Este'));
    expect(screen.queryByText(HAMBRE)).toBeNull();
  });

  it('al fortificar quita solo las tropas que hacen falta de ese territorio, y lo dice antes', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    for (let i = 0; i < 2; i++) await usuario.click(territorio('Canadá Este'));
    await usuario.click(territorio('Canadá Oeste'));
    // Quedan 8 de oro: no hay que quitar nada.
    expect(boton('Fortificar por 6 de oro')).toBeTruthy();
    for (let i = 0; i < 2; i++) await usuario.click(territorio('Canadá Oeste'));
    await usuario.click(boton('Fortificar por 6 de oro (quita 1 tropa)'));
    expect(acciones.mock.calls).toEqual([[{ tipo: 'fortificar', territorio: 'no-a' }]]);
    await frase('4 tropas marcadas: sin oro para más.');
    expect(etiqueta('Canadá Oeste')).toContain('2 tropas marcadas');
    expect(etiqueta('Canadá Este')).toContain('2 tropas marcadas');
    await waitFor(() => expect(boton('Reclutar 4 e ir a atacar').ariaDisabled).not.toBe('true'));
  });

  it('no fortifica con el oro de lo marcado en otros territorios', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    for (let i = 0; i < 4; i++) await usuario.click(territorio('Canadá Este'));
    await usuario.click(territorio('EE. UU. Este'));
    await usuario.click(territorio('Canadá Oeste'));
    // Quedan 2 de oro y otros 2 marcados aquí.
    const fortificar = boton('Fortificar: faltan 2 de oro');
    expect(fortificar.getAttribute('aria-disabled')).toBe('true');
    await usuario.click(fortificar);
    expect(acciones).not.toHaveBeenCalled();
    expect(etiqueta('Canadá Oeste')).toContain('1 tropa marcada');
    expect(etiqueta('Canadá Este')).toContain('4 tropas marcadas');
  });

  it('si no se llega a fortificar, vuelve lo que se había quitado', async () => {
    const { usuario, enviar, acciones } = mostrar(ESCENARIOS.miTurno);
    for (let i = 0; i < 5; i++) await usuario.click(territorio('Canadá Oeste'));
    // El servidor la rechaza: ese territorio no es de quien juega.
    acciones.mockImplementationOnce(() => enviar({ tipo: 'fortificar', territorio: 'se-a' }));
    await usuario.click(boton('Fortificar por 6 de oro (quita 1 tropa)'));
    expect(etiqueta('Canadá Oeste')).toContain('4 tropas marcadas');
    await waitFor(() => expect(etiqueta('Canadá Oeste')).toContain('5 tropas marcadas'));
  });

  it('si una compra falla, conserva el resto y dice cuál no se ha hecho', async () => {
    const { usuario, enviar, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(territorio('Canadá Oeste'));
    await usuario.click(territorio('EE. UU. Este'));
    let veces = 0;
    acciones.mockImplementation((accion) =>
      // La segunda no la acepta el servidor.
      enviar(++veces === 2 && accion.tipo === 'reclutar' ? { ...accion, tropas: 99 } : accion),
    );
    await usuario.click(boton('Reclutar 3 e ir a atacar'));
    expect(
      await screen.findByText(
        'No se ha podido reclutar 1 tropa en Canadá Oeste. Sigue marcado lo demás.',
      ),
    ).toBeTruthy();
    expect(veces).toBe(2);
    expect(etiqueta('Canadá Este')).toContain('6 tropas');
    expect(etiqueta('Canadá Este')).not.toContain('marcada');
    expect(etiqueta('EE. UU. Este')).toContain('1 tropa marcada');

    await usuario.click(boton('Reclutar 2 e ir a atacar'));
    await frase('Elige desde dónde atacas.');
    expect(etiqueta('Canadá Este')).toContain('6 tropas');
    expect(etiqueta('EE. UU. Este')).toContain('7 tropas');
  });

  it('terminar el turno no pierde lo marcado', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Reclutar y terminar'));
    await screen.findByText('Turno de Leo');
    expect(acciones.mock.calls.map(([a]) => a.tipo)).toEqual(['reclutar', 'terminarTurno']);
  });

  it('sin conexión no envía nada y conserva lo marcado', async () => {
    const { usuario, cliente, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    act(() => cliente.alternarConexion());
    expect(screen.getByText(/Sin conexión/)).toBeTruthy();
    await usuario.click(boton('Reclutar 1 e ir a atacar'));
    expect(acciones).not.toHaveBeenCalled();
    act(() => cliente.alternarConexion());
    expect(boton('Reclutar 1 e ir a atacar')).toBeTruthy();
  });
});

describe('atacar', () => {
  const alAtaque = async (escenario: Escenario) => {
    const todo = mostrar(escenario);
    await todo.usuario.click(boton('Ir a atacar'));
    await frase('Elige desde dónde atacas.');
    return todo;
  };

  it('son tres toques: origen, objetivo y «Atacar»', async () => {
    const { usuario, acciones } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Países Nórdicos'));
    await frase('Elige a quién atacas desde Países Nórdicos.');
    expect(etiqueta('Rusia')).toContain('la conquistas, puedes atacarlo');
    await usuario.click(territorio('Rusia'));
    await frase('Conquistarás Rusia.');
    expect(screen.getByText('Países Nórdicos se quedarán sin control suficiente.')).toBeTruthy();
    await usuario.click(boton('Atacar'));
    expect(acciones.mock.calls).toEqual([
      [{ tipo: 'atacar', origen: 'no-c', destino: 'ne-c', tropas: 10 }],
    ]);
    // El resultado sale junto al territorio y no hay que cerrarlo para seguir.
    expect(await screen.findByText('Has conquistado Rusia')).toBeTruthy();
    expect(etiqueta('Rusia')).toContain('tuyo');
    await frase('Elige desde dónde atacas.');
    await usuario.click(territorio('EE. UU. Este'));
    expect(screen.queryByText('Has conquistado Rusia')).toBeNull();
    await frase('Elige a quién atacas desde EE. UU. Este.');
  });

  it('dice qué falta para quedárselo si se envían pocas tropas', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Países Nórdicos'));
    await usuario.click(territorio('Europa Occidental'));
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    await frase('Podrías vencer, pero te faltan 3 tropas para quedártela.');
    expect(screen.queryByText(/Ocupar|guarnición/i)).toBeNull();
  });

  it('elegir primero al enemigo basta si solo hay un origen', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Rusia'));
    await frase('Conquistarás Rusia.');
    expect(screen.getByRole('spinbutton').getAttribute('aria-valuenow')).toBe('10');
  });

  it('elegir primero al enemigo hace brillar sus orígenes si hay varios', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Europa Occidental'));
    await frase('Elige desde dónde atacas Europa Occidental.');
    expect(etiqueta('Países Nórdicos')).toContain('puedes atacar desde aquí');
    expect(etiqueta('EE. UU. Este')).toContain('puedes atacar desde aquí');
    expect(etiqueta('EE. UU. Oeste')).not.toContain('puedes');
    await usuario.click(territorio('EE. UU. Este'));
    expect(boton('Atacar')).toBeTruthy();
  });

  it('un socio de pacto no se puede atacar y da acceso a romperlo', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.socio);
    await usuario.click(territorio('Países Nórdicos'));
    expect(etiqueta('Rusia')).not.toContain('puedes atacarlo');
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText('Tienes un pacto con Leo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Atacar' })).toBeNull();
    await usuario.click(boton('Romper el pacto…'));
    const panel = within(screen.getByRole('complementary', { name: 'Pactos' }));
    expect(panel.getByRole('button', { name: 'Traicionar…' })).toBeTruthy();
  });

  it('con dos pactos con la misma persona, avisa de que hay que romper los dos', async () => {
    const { usuario } = mostrar(ESCENARIOS.cargado);
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText(/Tienes dos pactos: para atacar, rompe los dos\./)).toBeTruthy();
  });

  it('tocar algo que no sirve enseña su información y por qué no', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Oeste'));
    await frase('Canadá Oeste');
    expect(screen.getByText(/no tiene al lado a quién atacar/)).toBeTruthy();
    await usuario.click(territorio('Australia'));
    await frase('Australia');
    expect(screen.getByText('No tienes ningún territorio conectado con él.')).toBeTruthy();
  });

  it('si no se pueden enviar todas, dice cuántas ya han actuado', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.miTurno, (p) => (p.territorios['no-c'].agotadas = 9)),
    );
    await usuario.click(territorio('Países Nórdicos'));
    expect(
      screen.getByText('Puedes enviar hasta 2. Las otras 9 ya han actuado.'),
    ).toBeTruthy();
    await usuario.click(territorio('Rusia'));
    expect(screen.getByText(/Las otras 9 ya han actuado/)).toBeTruthy();
    await usuario.click(boton('Cancelar'));
    await usuario.click(territorio('EE. UU. Este'));
    expect(screen.getByText('Puedes enviar hasta 5. Al menos 1 debe quedarse.')).toBeTruthy();
  });

  it('Escape retrocede de uno en uno', async () => {
    const { usuario } = await alAtaque(ESCENARIOS.miTurno);
    await usuario.click(territorio('Países Nórdicos'));
    await usuario.click(territorio('Rusia'));
    await usuario.keyboard('{Escape}');
    await frase('Elige a quién atacas desde Países Nórdicos.');
    await usuario.keyboard('{Escape}');
    await frase('Elige desde dónde atacas.');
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

describe('mover y cambiar de paso', () => {
  it('quien vuelve a entrar después de atacar o mover sigue en el paso 2', async () => {
    mostrar(con(ESCENARIOS.miTurno, (p) => (p.territorios['no-e'].agotadas = 3)));
    await frase('Elige desde dónde atacas.');
    expect(screen.getByText('Para reclutar más, vuelve al paso 1.')).toBeTruthy();
    expect(boton('Volver al paso 1, Reclutar')).toBeTruthy();
  });

  it('propone lo que sobra y avisa solo si el origen pierde el control', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(boton('Ir a atacar'));
    await usuario.click(boton('Ir a mover'));
    await frase(/^Refuerza tus fronteras/);
    await usuario.click(territorio('Canadá Este'));
    await frase('Elige adónde van las tropas de Canadá Este.');
    await usuario.click(territorio('EE. UU. Este'));
    await frase('Pasarán 2 tropas a EE. UU. Este.');
    expect(screen.queryByText(/sin control/)).toBeNull();
    await usuario.click(boton('Una más'));
    expect(screen.getByText('Canadá Este se quedará sin control suficiente.')).toBeTruthy();
    await usuario.click(boton('Mover'));
    expect(acciones).toHaveBeenLastCalledWith({
      tipo: 'mover',
      origen: 'no-b',
      destino: 'no-e',
      tropas: 3,
    });
    await frase(/^Refuerza tus fronteras/);
    await usuario.click(boton('Terminar turno'));
    await waitFor(() => expect(screen.getByText('Turno de Leo')).toBeTruthy());
  });

  it('se puede volver a un paso anterior y seguir reclutando', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Reclutar 1 e ir a atacar'));
    await frase('Elige desde dónde atacas.');
    await usuario.click(boton('Volver al paso 1, Reclutar'));
    await frase('Puedes reclutar 6 tropas. Toca tus territorios.');
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(boton('Reclutar 1 e ir a atacar'));
    await frase('Elige desde dónde atacas.');
    expect(acciones).toHaveBeenCalledTimes(2);
  });

  it('salta el ataque de la primera ronda con dos jugadores y dice por qué', async () => {
    const { usuario } = mostrar(ESCENARIOS.dos);
    await usuario.click(boton('Ir a atacar'));
    await frase(/^Refuerza tus fronteras/);
    expect(screen.getByText(/quien empieza no puede atacar en la primera ronda/)).toBeTruthy();
  });

  it('empieza por el ataque si no hay oro', async () => {
    mostrar(con(ESCENARIOS.miTurno, (p) => (p.jugadores[0]!.oro = 1)));
    await frase('Elige desde dónde atacas.');
    expect(screen.getByText('No tienes oro para reclutar.')).toBeTruthy();
  });

  it('si no quedan ataques lo dice y lleva a mover', async () => {
    const { usuario } = mostrar(
      con(ESCENARIOS.miTurno, (p) => {
        for (const t of Object.values(p.territorios))
          if (t.dueno === 'j1' && t.id !== 'no-c') t.agotadas = t.tropas;
      }),
    );
    await usuario.click(territorio('Rusia'));
    await usuario.click(boton('Atacar'));
    await frase('Tus tropas junto a enemigos ya han actuado o son muy pocas.');
    expect(boton('Ir a mover')).toBeTruthy();
  });

  it('un doble clic en «Mover» no termina el turno', async () => {
    const { usuario, acciones } = mostrar(ESCENARIOS.miTurno);
    await usuario.click(boton('Ir a atacar'));
    await usuario.click(boton('Ir a mover'));
    await usuario.click(territorio('Canadá Este'));
    await usuario.click(territorio('EE. UU. Este'));
    const parado = Date.now();
    vi.mocked(Date.now).mockImplementation(() => parado);
    await usuario.click(boton('Mover'));
    await frase(/^Refuerza tus fronteras/);
    await usuario.click(boton('Terminar turno'));
    expect(acciones.mock.calls.map(([a]) => a.tipo)).toEqual(['mover']);
  });
});

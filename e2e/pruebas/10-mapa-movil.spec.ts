import { MAPA, TERRITORIO_IDS, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { empezarPartida, jugarTurno } from '../ayudas/partida';
import { MOVIL, PASOS, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test('en el móvil, al llegar mi turno se ven todos mis territorios', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  await jugarTurno(leo, 1);
  await leo.esperar('el turno de otro', () => !leo.leToca);
  await leo.esperarTurno();

  const mios = TERRITORIO_IDS.filter((id) => leo.vista.territorios[id].dueno === leo.jugadorId);
  const tapados = async () => {
    const barra = (await leo.barra.boundingBox())!;
    const fuera: string[] = [];
    for (const id of mios) {
      const caja = (await leo.territorio(id).boundingBox())!;
      const x = caja.x + caja.width / 2;
      const y = caja.y + caja.height / 2;
      if (x < 0 || x > MOVIL.viewport.width || y < 90 || y > barra.y) fuera.push(id);
    }
    return fuera;
  };
  await expect.poll(tapados, { timeout: 2_000 }).toEqual([]);
  await leo.foto('mapa-movil-en-mi-turno');
});

test('en el móvil el mapa ocupa al menos el 60 % de la altura mientras se elige', async ({
  browser,
}) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const { height } = MOVIL.viewport;
  const parteDelMapa = async () => {
    const cabecera = (await leo.page.locator('header').boundingBox())!;
    const barra = (await leo.barra.boundingBox())!;
    return (barra.y - cabecera.y - cabecera.height) / height;
  };
  const partes: Record<string, number> = {};
  for (const paso of PASOS) {
    await leo.irAlPaso(paso);
    partes[paso] = await parteDelMapa();
    if (paso !== 'Reclutar') {
      await leo.elegir((await leo.activos())[0]!);
      partes[`${paso}, con el origen elegido`] = await parteDelMapa();
      await leo.foto(`mapa-movil-${paso.toLowerCase()}`);
      await leo.pulsar(leo.boton('Cancelar'));
    }
  }
  console.log(`  ${Object.entries(partes).map(([p, n]) => `${p}: ${Math.round(n * 100)} %`).join('; ')}`);
  for (const [paso, parte] of Object.entries(partes)) {
    expect(parte, paso).toBeGreaterThanOrEqual(0.6);
  }
});

test('en el móvil los botones de cada paso miden al menos 44 px de alto', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const comprobar = async () => {
    for (const boton of await leo.barra.getByRole('button').all()) {
      const caja = (await boton.boundingBox())!;
      expect(Math.round(caja.height), await boton.innerText()).toBeGreaterThanOrEqual(44);
    }
  };
  for (const paso of PASOS) {
    await leo.irAlPaso(paso);
    await comprobar();
    if (paso === 'Reclutar') continue;
    await leo.elegir((await leo.activos())[0]!);
    await comprobar();
    await leo.pulsar(leo.boton('Cancelar'));
  }
});

// Los territorios quedan a menos de un dedo y sus zonas de toque se pisan: gana la más cercana.
test('en el móvil, con todo el mundo a la vista, cada toque va a su territorio', async ({
  browser,
}) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  const juntos: TerritorioId[] = ['se-b', 'se-d', 'se-e'];
  // El puesto se sortea y hace falta el del sureste, que es donde están más juntos.
  await expect(async () => {
    await empezarPartida([leo], 1);
    expect(leo.jugador(leo.jugadorId!).capital).toBe('se-a');
  }).toPass({ timeout: 60_000 });
  await leo.esperarTurno();
  await leo.pulsar(leo.page.getByRole('button', { name: 'Ver todo el mundo' }));
  await leo.page.getByRole('button', { name: 'Ver mis territorios' }).waitFor();
  const recibido: string[] = [];
  for (const id of juntos) {
    await leo.puntoDe(id);
    const caja = (await leo.territorio(id).boundingBox())!;
    await leo.page.touchscreen.tap(caja.x + caja.width / 2, caja.y + caja.height / 2);
    await expect(leo.elegido).toHaveCount(1);
    recibido.push((await leo.elegido.getAttribute('aria-label'))!.split(',')[0]!);
    await leo.pulsar(leo.boton('Deshacer todo'));
    await expect(leo.elegido).toHaveCount(0);
  }
  expect(recibido).toEqual(juntos.map((id) => MAPA[id].nombre));
});

// Al cambiar de paso el mapa se recoloca en el acto. Mientras se mueve, un toque lo para y no elige
// nada; una vez quieto, ya no se mueve solo.
test('en el móvil, el mapa no se mueve bajo el dedo al cambiar de paso', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const { page } = leo;
  const { capital } = leo.jugador(leo.jugadorId!);
  await leo.puntoDe(capital!);
  for (const [dx, dy] of [
    [0, -100],
    [-90, 0],
  ] as const) {
    await page.mouse.move(200, 330);
    await page.mouse.down();
    await page.mouse.move(200 + dx, 330 + dy, { steps: 5 });
    await page.mouse.up();
  }
  // El juego respeta durante 6 s el mapa que alguien acaba de mover.
  await page.waitForTimeout(6_300);
  // Todo de una vez, dentro de la página, para no perder ni un cuadro.
  const recorrido = await leo.mapa.evaluate(async (mapa) => {
    const botones = [...mapa.querySelectorAll<HTMLElement>('button[data-territorio]')];
    const sitios = () =>
      botones.map((b) => {
        const { x, y } = b.getBoundingClientRect();
        return `${Math.round(x)},${Math.round(y)}`;
      });
    const pulsar = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Ir a atacar',
    )!;
    let antes = sitios().join();
    pulsar.click();
    const comienzo = performance.now();
    let ultimo = 0;
    while (performance.now() - comienzo < 1_200) {
      await new Promise(requestAnimationFrame);
      const ahora = sitios().join();
      if (ahora !== antes) ultimo = performance.now() - comienzo;
      antes = ahora;
    }
    return ultimo;
  });
  await leo.comprobarPaso('Atacar');
  console.log(`  El mapa deja de moverse ${Math.round(recorrido)} ms después de cambiar de paso`);
  expect(recorrido).toBeLessThan(600);
});

test('en el móvil, tocar el mapa mientras se mueve lo para y no elige nada', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const { capital } = leo.jugador(leo.jugadorId!);
  await leo.puntoDe(capital!);
  // Dentro de la página: el vuelo dura menos de lo que tarda en llegar un toque desde fuera.
  const tocar = (id: string, enMarcha: boolean) =>
    leo.mapa.evaluate(
      async (mapa, [id, enMarcha]) => {
        if (enMarcha) {
          document.querySelector<HTMLElement>('button[aria-label="Ver todo el mundo"]')!.click();
          await new Promise((listo) => setTimeout(listo, 80));
        }
        const boton = mapa.querySelector<HTMLElement>(`button[data-territorio="${id}"]`)!;
        const { x, y, width, height } = boton.getBoundingClientRect();
        const punto = { clientX: x + width / 2, clientY: y + height / 2, bubbles: true };
        boton.dispatchEvent(new PointerEvent('pointerdown', { ...punto, pointerId: 7 }));
        boton.dispatchEvent(new PointerEvent('pointerup', { ...punto, pointerId: 7 }));
        boton.dispatchEvent(new MouseEvent('click', { ...punto, detail: 1, cancelable: true }));
      },
      [id, enMarcha] as const,
    );
  await tocar(capital!, true);
  await leo.puntoDe(capital!);
  await expect(leo.elegido).toHaveCount(0);
  await tocar(capital!, false);
  await expect(leo.elegido).toHaveCount(1);
});

test('en el móvil, al volver al paso 1 se ven otra vez todos mis territorios', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const { capital } = leo.jugador(leo.jugadorId!);
  await leo.puntoDe(capital!);
  const mios = TERRITORIO_IDS.filter((id) => leo.vista.territorios[id].dueno === leo.jugadorId);
  const fuera = async () => {
    const cabecera = (await leo.page.locator('header').boundingBox())!;
    const barra = (await leo.barra.boundingBox())!;
    const ids: string[] = [];
    for (const id of mios) {
      const caja = (await leo.territorio(id).boundingBox())!;
      const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
      const dentro =
        x > 0 && x < MOVIL.viewport.width && y > cabecera.y + cabecera.height && y < barra.y;
      if (!dentro) ids.push(id);
    }
    return ids;
  };
  await leo.irAlPaso('Atacar');
  for (let i = 0; i < 4; i++) await leo.pulsar(leo.page.getByRole('button', { name: 'Acercar' }));
  await expect.poll(fuera).not.toEqual([]);
  await leo.irAlPaso('Reclutar');
  await expect.poll(fuera, { timeout: 2_000 }).toEqual([]);

  // Con todos a la vista, ir y volver no mueve el mapa.
  await leo.pulsar(leo.page.getByRole('button', { name: 'Alejar' }));
  const antes = await leo.puntoDe(capital!);
  await leo.irAlPaso('Atacar');
  await leo.irAlPaso('Reclutar');
  expect(await leo.puntoDe(capital!)).toEqual(antes);
});

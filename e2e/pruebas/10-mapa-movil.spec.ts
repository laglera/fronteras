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

// Fallo del juego: le faltan 2 px. La cabecera mide 106 y la barra 233, y quedan 505 de 844.
test.fail('en el móvil el mapa ocupa al menos el 60 % de la altura mientras se elige', async ({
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

// Fallo del juego: los territorios quedan a menos de un dedo y sus zonas de toque se pisan. Tocar el
// centro de Indonesia marca una tropa en Indochina, y el de Indochina, en la India.
test.fail('en el móvil, con todo el mundo a la vista, cada toque va a su territorio', async ({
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

// Fallo del juego: al cambiar de paso o dar una orden, el mapa se recoloca solo a los 400 ms. Quien
// toca justo entonces lo que está viendo da en otro territorio o en el mar.
test.fail('en el móvil, el mapa no se mueve bajo el dedo al cambiar de paso', async ({ browser }) => {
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
  await leo.pulsar(leo.boton('Ir a atacar'));
  await leo.comprobarPaso('Atacar');
  // Todo de una vez, dentro de la página: lo que se ve al cambiar de paso y lo que hay ahí después.
  const movidos = await leo.mapa.evaluate(async (mapa) => {
    const botones = [...mapa.querySelectorAll<HTMLElement>('button[data-territorio]')];
    const debajo = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-territorio]')?.dataset.territorio;
    const vistos = botones.flatMap((b) => {
      const { x, y, width, height } = b.getBoundingClientRect();
      const punto = { id: b.dataset.territorio, x: x + width / 2, y: y + height / 2 };
      return debajo(punto.x, punto.y) === punto.id ? [punto] : [];
    });
    await new Promise((listo) => setTimeout(listo, 700));
    return vistos.filter(({ id, x, y }) => debajo(x, y) !== id).map(({ id }) => id);
  });
  expect(movidos).toEqual([]);
});

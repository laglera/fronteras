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
    for (const boton of await leo.barra.getByRole('button').all()) {
      const caja = (await boton.boundingBox())!;
      expect(Math.round(caja.height), await boton.innerText()).toBeGreaterThanOrEqual(44);
    }
  }
  console.log(`  ${Object.entries(partes).map(([p, n]) => `${p}: ${Math.round(n * 100)} %`).join('; ')}`);
  for (const [paso, parte] of Object.entries(partes)) {
    expect(parte, paso).toBeGreaterThanOrEqual(0.6);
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

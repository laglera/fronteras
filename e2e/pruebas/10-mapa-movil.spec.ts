import { CONTINENTES, MAPA, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { misTerritorios, movimientoPosible } from '../ayudas/conquistas';
import { empezarPartida, jugarTurno } from '../ayudas/partida';
import { MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test('en el móvil, al llegar mi turno se ven todos mis territorios', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  await jugarTurno(leo, 1);
  await leo.esperar('el turno de otro', () => !leo.leToca);
  await leo.esperarTurno();

  const mios = misTerritorios(leo.vista);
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

  await test.step('la barra no tapa los botones del mapa', async () => {
    await leo.elegir(mios[0]!);
    const holgura = async () => {
      const boton = (await leo.page.getByRole('button', { name: 'Acercar' }).boundingBox())!;
      return (await leo.barra.boundingBox())!.y - (boton.y + boton.height);
    };
    await expect.poll(holgura, { timeout: 2_000 }).toBeGreaterThan(0);
  });
});

/** Todo lo que puede ocupar la barra durante el turno propio. */
async function enCadaMomento(leo: Persona, mirar: (momento: string) => Promise<void>) {
  const { origen, destino } = movimientoPosible(leo.vista)!;
  await mirar('sin elegir nada');
  await leo.elegir(origen);
  await mirar('territorio propio');
  await leo.pulsarOrden('Reforzar');
  await mirar('cuántas reforzar');
  await leo.cerrarRueda();
  await leo.elegir(origen);
  await leo.pulsarOrden(/^Mover \d+ libres?$/);
  await mirar('adónde mover');
  await leo.tocarTerritorio(destino);
  await mirar('cuántas mover');
  await leo.cerrarRueda();
  await leo.elegir((await leo.activos())[0]!);
  await mirar('ataque');
  await leo.cerrarRueda();
  await leo.pulsarOrden('Terminar turno');
  await expect(leo.boton('Terminar igualmente')).toBeVisible();
  await mirar('con tropas nuevas sin usar');
}

test('en el móvil el mapa ocupa al menos el 60 % de la altura mientras se elige', async ({
  browser,
}) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarAtaques();
  const { height } = MOVIL.viewport;
  const parteDelMapa = async () => {
    const cabecera = (await leo.page.locator('main > header').boundingBox())!;
    const barra = (await leo.barra.boundingBox())!;
    return (barra.y - cabecera.y - cabecera.height) / height;
  };
  const partes: Record<string, number> = {};
  await enCadaMomento(leo, async (momento) => {
    partes[momento] = await parteDelMapa();
    await leo.foto(`mapa-movil-${momento.replaceAll(' ', '-')}`);
  });
  console.log(`  ${Object.entries(partes).map(([p, n]) => `${p}: ${Math.round(n * 100)} %`).join('; ')}`);
  for (const [momento, parte] of Object.entries(partes)) {
    expect(parte, momento).toBeGreaterThanOrEqual(0.6);
  }
});

test('en el móvil los botones miden al menos 44 px de alto', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarAtaques();
  await enCadaMomento(leo, async (momento) => {
    for (const boton of await leo.barra.or(leo.rueda).getByRole('button').all()) {
      // Sin contar con que la rueda crece al abrirse.
      const alto = await boton.evaluate((el) => (el as HTMLElement).offsetHeight);
      expect(alto, `${momento}: ${await boton.innerText()}`).toBeGreaterThanOrEqual(44);
    }
  });
});

// Los territorios de Europa quedan a menos de un dedo. Un toque en el número elige el suyo; si cae
// entre dos, el mapa se acerca para poder tocarlos sin equivocarse.
test('en el móvil, con todo el mundo a la vista, cada toque va a su territorio', async ({
  browser,
}) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 1);
  await leo.esperarTurno();
  const verMundo = async () => {
    // Al elegir uno, el mapa puede haberse acercado a él.
    const alejar = leo.page.getByRole('button', { name: 'Ver todo el mundo' });
    if (await alejar.isVisible()) await leo.pulsar(alejar);
    await leo.page.getByRole('button', { name: 'Ver mis territorios' }).waitFor();
  };
  const centro = async (id: TerritorioId) => {
    await leo.puntoDe(id);
    const caja = (await leo.territorio(id).boundingBox())!;
    return { x: caja.x + caja.width / 2, y: caja.y + caja.height / 2 };
  };
  const recibido: string[] = [];
  const { europa } = CONTINENTES;
  for (const id of europa.territorios) {
    await verMundo();
    const { x, y } = await centro(id);
    await leo.page.touchscreen.tap(x, y);
    await expect(leo.elegido).toHaveCount(1);
    recibido.push((await leo.elegido.getAttribute('aria-label'))!.split(',')[0]!);
    await leo.cerrarRueda();
  }
  expect(recibido).toEqual(europa.territorios.map((id) => MAPA[id].nombre));

  await verMundo();
  const [a, b] = [await centro('europa-central'), await centro('ucrania-y-balcanes')];
  await leo.page.touchscreen.tap((a.x + b.x) / 2, (a.y + b.y) / 2);
  const separacion = async () => {
    const [c, d] = [await centro('europa-central'), await centro('ucrania-y-balcanes')];
    return Math.hypot(c.x - d.x, c.y - d.y);
  };
  await expect.poll(separacion, { timeout: 3_000 }).toBeGreaterThan(44);
  await expect(leo.elegido).toHaveCount(0);
});

// Al elegir un territorio el mapa se recoloca en el acto. Mientras se mueve, un toque lo para y no elige
// nada; una vez quieto, ya no se mueve solo.
test('en el móvil, el mapa no se mueve bajo el dedo después de elegir', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const { page } = leo;
  const propio = misTerritorios(leo.vista)[0]!;
  await leo.puntoDe(propio);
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
  const recorrido = await leo.mapa.evaluate(async (mapa, id) => {
    const botones = [...mapa.querySelectorAll<HTMLElement>('button[data-territorio]')];
    const sitios = () =>
      botones.map((b) => {
        const { x, y } = b.getBoundingClientRect();
        return `${Math.round(x)},${Math.round(y)}`;
      });
    const pulsar = botones.find((b) => b.dataset.territorio === id)!;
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
  }, propio);
  await expect(leo.rueda).toHaveCount(1);
  console.log(`  El mapa deja de moverse ${Math.round(recorrido)} ms después de elegir`);
  expect(recorrido).toBeLessThan(600);
});

test('en el móvil, tocar el mapa mientras se mueve lo para y no elige nada', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  const propio = misTerritorios(leo.vista)[0]!;
  await leo.puntoDe(propio);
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
  await tocar(propio, true);
  await leo.puntoDe(propio);
  await expect(leo.elegido).toHaveCount(0);
  await tocar(propio, false);
  await expect(leo.elegido).toHaveCount(1);
});

test('el navegador no puede desplazar el mapa por su cuenta', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  // Es lo que intenta al dar el foco a un botón que asoma por un borde. Si pudiera, los toques
  // caerían en el territorio de al lado.
  const movido = await leo.mapa.evaluate((mapa) => {
    mapa.scrollTo(100, 100);
    return [mapa.scrollLeft, mapa.scrollTop];
  });
  expect(movido).toEqual([0, 0]);
});

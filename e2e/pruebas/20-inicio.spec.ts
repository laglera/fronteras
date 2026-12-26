import { expect, type Locator, type Page } from '@playwright/test';
import { ESCRITORIO, MOVIL } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const CAPTURAS = process.env.CAPTURAS ?? 'capturas';
/** Columnas de teselas que dan la vuelta al mundo. */
const COLUMNAS = 8;
/** El mapa sigue solo a los 4 s de soltarlo. */
const PAUSA_MS = 4_000;

const capa = (page: Page): Locator => page.locator('main [aria-hidden] > div').first();
const sitio = (page: Page) =>
  capa(page).evaluate((el) => {
    const { e: x, f: y } = new DOMMatrix(getComputedStyle(el).transform);
    return { x, y };
  });

/** Espera a que estén dibujadas todas las teselas puestas. */
const cargado = (page: Page) =>
  expect
    .poll(() =>
      capa(page)
        .locator('img')
        .evaluateAll(
          (l) =>
            l.length > 0 && (l as HTMLImageElement[]).every((i) => i.complete && i.naturalWidth),
        ),
    )
    .toBeTruthy();

/** Cuánto avanza en un rato, en píxeles: hacia el este es negativo. */
async function avance(page: Page, ms: number): Promise<number> {
  const { x } = await sitio(page);
  await page.waitForTimeout(ms);
  return (await sitio(page)).x - x;
}

async function arrastrar(page: Page, dx: number, dy = 0): Promise<void> {
  const caja = (await capa(page).locator('..').boundingBox())!;
  const [x, y] = [caja.x + caja.width / 2, caja.y + caja.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

test('el mundo gira solo, se arrastra y sigue al soltarlo', async ({ browser }) => {
  const page = await (await browser.newContext(ESCRITORIO)).newPage();
  const fallos: string[] = [];
  page.on('pageerror', (e) => fallos.push(e.message));
  page.on('console', (m) => m.type() === 'error' && fallos.push(m.text()));
  await page.goto('/');
  await cargado(page);
  await page.screenshot({ path: `${CAPTURAS}/inicio-europa.png` });
  expect(await avance(page, 1_000)).toBeLessThan(-2);

  const antes = await sitio(page);
  await arrastrar(page, 300, -100);
  const despues = await sitio(page);
  expect(despues.x - antes.x).toBeGreaterThan(200);
  expect(despues.y - antes.y).toBeLessThan(-50);
  expect(await avance(page, 1_000)).toBe(0);
  await page.waitForTimeout(PAUSA_MS);
  expect(await avance(page, 1_000)).toBeLessThan(-2);
  // Un campo con el foco no lo para en el escritorio.
  await page.getByLabel('Tu apodo').click();
  expect(await avance(page, 1_000)).toBeLessThan(-2);
  expect(fallos).toEqual([]);
});

test('da la vuelta entera sin huecos y llega a los dos polos', async ({ browser }) => {
  const page = await (await browser.newContext(ESCRITORIO)).newPage();
  await page.goto('/');
  await cargado(page);
  const vistas = new Set<string>();
  const inicio = await sitio(page);
  const lado = await capa(page)
    .locator('img')
    .first()
    .evaluate((i) => (i as HTMLElement).offsetWidth);
  for (let i = 0; i < 30 && (await sitio(page)).x - inicio.x < lado * COLUMNAS; i++) {
    await arrastrar(page, 420);
    await cargado(page);
    const huecos = await capa(page).evaluate((el) => {
      const marco = el.parentElement!.getBoundingClientRect();
      const cajas = [...el.children].map((i) => i.getBoundingClientRect());
      let sin = 0;
      for (let x = marco.left + 1; x < marco.right; x += 7)
        for (let y = marco.top + 1; y < marco.bottom; y += 97)
          if (!cajas.some((c) => x >= c.left && x <= c.right && y >= c.top && y <= c.bottom)) sin++;
      return sin;
    });
    expect(huecos).toBe(0);
    for (const src of await capa(page)
      .locator('img')
      .evaluateAll((l) => l.map((i) => i.getAttribute('src')!)))
      vistas.add(/noche\/(\d)-/.exec(src)![1]!);
    if (vistas.has('0') && vistas.has('7')) {
      if (!vistas.has('foto')) await page.screenshot({ path: `${CAPTURAS}/inicio-pacifico.png` });
      vistas.add('foto');
    }
  }
  vistas.delete('foto');
  expect(vistas.size).toBe(COLUMNAS);
  await arrastrar(page, 0, -400);
  await arrastrar(page, 0, -400);
  await cargado(page);
  const sur = await sitio(page);
  await arrastrar(page, 0, -200);
  expect((await sitio(page)).y).toBe(sur.y);
  await page.screenshot({ path: `${CAPTURAS}/inicio-sur.png` });
});

test('con «reducir movimiento» no gira solo, pero se arrastra', async ({ browser }) => {
  const page = await (
    await browser.newContext({ ...ESCRITORIO, reducedMotion: 'reduce' })
  ).newPage();
  await page.goto('/');
  await cargado(page);
  expect(await avance(page, 1_500)).toBe(0);
  await arrastrar(page, -200);
  expect(await avance(page, PAUSA_MS + 1_500)).toBe(0);
});

test('en el móvil se para al escribir, y arrastrarlo no estorba a la página', async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Los gestos de un dedo de verdad solo se imitan en Chromium.',
  );
  // Bajo, para que haya página que desplazar.
  const contexto = await browser.newContext({ ...MOVIL, viewport: { width: 390, height: 640 } });
  const page = await contexto.newPage();
  await page.goto('/');
  await cargado(page);
  await page.screenshot({ path: `${CAPTURAS}/inicio-movil.png` });
  expect(await avance(page, 1_500)).toBeLessThan(-1);
  await page.getByLabel('Tu apodo').tap();
  await page.waitForTimeout(100);
  expect(await avance(page, 1_500)).toBe(0);
  await page.getByLabel('Tu apodo').blur();
  await page.waitForTimeout(100);
  expect(await avance(page, 1_500)).toBeLessThan(-1);

  const cdp = await contexto.newCDPSession(page);
  const dedo = async (dx: number, dy: number) => {
    const punto = (i: number) => [{ x: 200 + (dx * i) / 10, y: 130 + (dy * i) / 10 }];
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: punto(0),
    });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(i) });
      // Un movimiento por cuadro, como un dedo.
      await page.waitForTimeout(20);
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  };
  const bajado = () => page.evaluate(() => scrollY);
  // Hacia un lado mueve el mapa y no la página.
  let antes = await sitio(page);
  await dedo(-120, 0);
  expect((await sitio(page)).x - antes.x).toBeLessThan(-60);
  expect(await bajado()).toBe(0);
  // Hacia arriba baja la página, y el mapa no se mueve.
  antes = await sitio(page);
  await dedo(0, -110);
  await expect.poll(bajado).toBeGreaterThan(40);
  expect((await sitio(page)).y).toBe(antes.y);
});

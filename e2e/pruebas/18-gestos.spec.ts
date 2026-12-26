import { expect, type Page } from '@playwright/test';
import { conSonido, sonidosDe } from '../ayudas/oido';
import { ESCRITORIO, MOVIL } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const CAPTURAS = process.env.CAPTURAS ?? 'capturas';

/** Escala y sitio del mapa, cuando ya está quieto. */
const camara = (page: Page) =>
  page.locator('.mapamundi').evaluate(async (mapa: HTMLElement) => {
    for (let antes = '', quieto = 0; quieto < 15; ) {
      await new Promise(requestAnimationFrame);
      const ahora = mapa.style.cssText;
      quieto = ahora === antes ? quieto + 1 : 0;
      antes = ahora;
    }
    const [s, x, y] = ['--s', '--x', '--y'].map((v) => parseFloat(mapa.style.getPropertyValue(v)));
    return { s: s!, x: x!, y: y! };
  });

/** Dos dedos que se separan. Ningún navegador de pruebas sabe hacerlo desde fuera de la página. */
const pellizcar = (page: Page, x: number, y: number, de: number, a: number) =>
  page.locator('.mapamundi').evaluate(
    async (mapa, [x, y, de, a]) => {
      // Solo se pueden capturar los dedos de verdad.
      mapa.setPointerCapture = () => {};
      const dedo = (tipo: string, pointerId: number, dx: number) =>
        mapa.dispatchEvent(
          new PointerEvent(tipo, { pointerId, clientX: x + dx, clientY: y, bubbles: true }),
        );
      dedo('pointerdown', 1, -de);
      dedo('pointerdown', 2, de);
      for (let i = 1; i <= 10; i++) {
        const d = de + ((a - de) * i) / 10;
        dedo('pointermove', 1, -d);
        dedo('pointermove', 2, d);
        await new Promise(requestAnimationFrame);
      }
      dedo('pointerup', 1, -a);
      dedo('pointerup', 2, a);
    },
    [x, y, de, a] as const,
  );

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`el mapa se arrastra, se acerca y se toca, y suena desde el primer toque, en ${aparato}`, async ({
    browser,
  }) => {
    const movil = aparato === 'móvil';
    const contexto = await browser.newContext(opciones);
    await conSonido(contexto);
    await contexto.addInitScript(() => localStorage.setItem('fronteras:avisos', 'ordenes'));
    const page = await contexto.newPage();
    const fallos: string[] = [];
    page.on('pageerror', (e) => fallos.push(e.message));
    await page.goto('/demo#miTurno');
    await page.addStyleTag({ content: 'details.fixed { display: none }' });
    const elegido = page.locator('.mapamundi button[aria-pressed="true"]');
    const { width, height } = opciones.viewport;
    const [cx, cy] = [width / 2, height * 0.4];

    await test.step('la página ocupa la pantalla justa y no se amplía con dos toques', async () => {
      await camara(page);
      const pagina = await page.evaluate(() => {
        const raiz = document.documentElement;
        const { touchAction, overscrollBehaviorY } = getComputedStyle(raiz);
        return [raiz.scrollHeight - innerHeight, touchAction, overscrollBehaviorY];
      });
      expect(pagina).toEqual([0, 'manipulation', 'none']);
      const barra = page.getByRole('region', { name: 'Órdenes y situación' });
      const caja = (await barra.boundingBox())!;
      expect(caja.y + caja.height).toBeCloseTo(height, 0);
    });

    await test.step('antes de tocar no hay audio; con el primer toque, sí', async () => {
      expect(await page.evaluate(() => window.oido)).toEqual({ contextos: 0, sonidos: [] });
      const titulo = page.getByText('Tu turno', { exact: true });
      await (movil ? titulo.tap() : titulo.click());
      const musica = async () =>
        (await sonidosDe(page)).filter((s) => s.nombre === 'musica-base').length;
      await expect.poll(musica).toBe(2);
    });

    await test.step('acercar con dos dedos deja quieto lo que hay entre ellos', async () => {
      const antes = await camara(page);
      await pellizcar(page, cx, cy, 30, 90);
      const ahora = await camara(page);
      expect(ahora.s / antes.s).toBeCloseTo(3, 1);
      const punto = (c: typeof antes) => (cx - c.x) / c.s;
      expect(Math.abs(punto(ahora) - punto(antes))).toBeLessThan(2);
    });

    await test.step('arrastrar mueve el mapa lo mismo que el puntero, y no elige nada', async () => {
      const antes = await camara(page);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx - 60, cy + 30, { steps: 6 });
      await page.mouse.up();
      const ahora = await camara(page);
      expect([ahora.x - antes.x, ahora.y - antes.y].map(Math.round)).toEqual([-60, 30]);
      expect(ahora.s).toBe(antes.s);
      await expect(elegido).toHaveCount(0);
    });

    if (!movil) {
      await test.step('la rueda del ratón acerca y aleja', async () => {
        const antes = await camara(page);
        await page.mouse.wheel(0, 200);
        await expect.poll(async () => (await camara(page)).s).toBeLessThan(antes.s);
      });
    }

    await test.step('tocar la tierra de un territorio lo elige y suena', async () => {
      const boton = page
        .locator('button[data-territorio]')
        .and(page.getByRole('button', { name: /^Europa Central, / }));
      // Con el mapa como al principio.
      await pellizcar(page, cx, cy, 90, 20);
      await camara(page);
      const { x, y, width: w, height: h } = (await boton.boundingBox())!;
      const [px, py] = [x + w / 2, y + h / 2];
      await (movil ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
      await expect(elegido).toHaveCount(1);
      const toques = async () => (await sonidosDe(page)).filter((s) => s.nombre === 'tocar').length;
      await expect.poll(toques).toBe(1);
      await camara(page);
      await page.screenshot({ path: `${CAPTURAS}/gestos-${aparato}.png` });
    });
    expect(fallos).toEqual([]);
  });
}

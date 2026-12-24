import { expect, type Page } from '@playwright/test';
import { ESCRITORIO, HORIZONTAL, MOVIL } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const PEQUENO = { ...MOVIL, viewport: { width: 360, height: 640 } };
const CAPTURAS = process.env.CAPTURAS ?? 'capturas';

/** Los de los cuatro bordes del mapa y tres del medio, donde están más juntos. */
const TERRITORIOS = {
  'Alaska y Canadá Oeste': 'ajeno',
  Groenlandia: 'propio',
  'Lejano Oriente': 'ajeno',
  Australia: 'neutral',
  'Argentina y Chile': 'neutral',
  'Islas Británicas': 'ajeno',
  'Europa Central': 'propio',
  Magreb: 'neutral',
} as const;

/** Lo que se ve en cada ángulo, en grados desde la derecha y hacia abajo. */
const SECTORES = {
  propio: [
    [210, 330, 'Atacar'],
    [330, 450, 'Mover'],
    [90, 210, 'Reforzar'],
  ],
  ajeno: [
    [180, 360, 'onquistar'],
    [0, 180, 'alianza'],
  ],
  neutral: [[0, 360, 'onquistar']],
  cantidad: [
    [180, 270, 'Una menos'],
    [270, 360, 'Una más'],
    [0, 180, 'Reforzar 4'],
  ],
} as const;

async function abrir(page: Page, nombre: string) {
  await page
    .locator('button[data-territorio]')
    .and(page.getByRole('button', { name: new RegExp(`^${nombre}, `) }))
    .evaluate((el) => (el as HTMLElement).click());
  await quieta(page);
}

/** Espera a que acabe de abrirse y a que se pare el mapa. */
const quieta = (page: Page) =>
  page.locator('.rueda .aro').evaluate(async (aro) => {
    const sitio = () => JSON.stringify(aro.getBoundingClientRect());
    let antes = '';
    for (let igual = 0; igual < 12; ) {
      await new Promise(requestAnimationFrame);
      igual = sitio() === antes ? igual + 1 : 0;
      antes = sitio();
    }
  });

/** Recorre el círculo entero y devuelve los puntos en los que se toca algo distinto de lo que se ve. */
const equivocados = (page: Page, sectores: (typeof SECTORES)[keyof typeof SECTORES]) =>
  page.evaluate((sectores) => {
    const aro = document.querySelector('.rueda .aro')!.getBoundingClientRect();
    const eje = document.querySelector('.rueda .eje')!.getBoundingClientRect();
    const [cx, cy, radio] = [aro.x + aro.width / 2, aro.y + aro.height / 2, aro.width / 2];
    // Hasta el sector queda un aro fino, que es parte del centro o del fondo.
    const hueco = eje.width / 2 + 5;
    const en = (grados: number, distancia: number) => {
      const a = (grados * Math.PI) / 180;
      return document.elementFromPoint(cx + Math.cos(a) * distancia, cy + Math.sin(a) * distancia);
    };
    const mal: string[] = [];
    const mirar = (grados: number, distancia: number, texto: string) => {
      const boton = en(grados, distancia)?.closest('.sector');
      if (!boton?.textContent.includes(texto))
        mal.push(`${grados}° a ${Math.round(distancia)}: ${boton?.textContent ?? 'nada'}, no ${texto}`);
    };
    for (const [desde, hasta, texto] of sectores)
      for (const distancia of [hueco + 3, (hueco + radio) / 2, radio - 3]) {
        // A menos de 2 px del límite por cada lado, y cada 5 grados por dentro.
        const margen = (2 / distancia) * (180 / Math.PI);
        mirar(desde + margen, distancia, texto);
        mirar(hasta - margen, distancia, texto);
        for (let g = desde + 5; g < hasta; g += 5) mirar(g, distancia, texto);
      }
    if (!en(0, 0)?.closest('.eje')) mal.push('el centro no es el territorio');
    for (let g = 0; g < 360; g += 5)
      if (en(g, radio + 4)?.closest('.sector, .eje')) mal.push(`${g}°: fuera del círculo`);
    return mal;
  }, sectores);

for (const [aparato, opciones, radio] of [
  ['escritorio', ESCRITORIO, 122],
  ['móvil', MOVIL, 122],
  ['un móvil de 360 px', PEQUENO, 122],
  ['un móvil en horizontal', HORIZONTAL, 98],
] as const) {
  test(`la rueda es un círculo entero y cada toque hace lo que se ve, en ${aparato}`, async ({
    browser,
  }) => {
    const contexto = await browser.newContext(opciones);
    await contexto.addInitScript(() => localStorage.setItem('fronteras:avisos', 'ordenes'));
    const page = await contexto.newPage();
    await page.goto('/demo#miTurno');
    await page.addStyleTag({ content: 'details.fixed { display: none }' });
    const comprobar = async (momento: string, sectores: Parameters<typeof equivocados>[1]) => {
      const aro = (await page.locator('.rueda .aro').boundingBox())!;
      const { width, height } = opciones.viewport;
      expect([aro.width, aro.height].map(Math.round), momento).toEqual([2 * radio, 2 * radio]);
      expect(
        aro.x >= 0 && aro.y >= 0 && aro.x + aro.width <= width && aro.y + aro.height <= height,
        `${momento}: cabe entera`,
      ).toBe(true);
      const barra = (await page.getByRole('region', { name: 'Órdenes y situación' }).boundingBox())!;
      expect(aro.y + aro.height, `${momento}: no pisa las órdenes`).toBeLessThanOrEqual(barra.y);
      expect(await equivocados(page, sectores), momento).toEqual([]);
      const foto = `${momento}-${aparato}`.replaceAll(' ', '-');
      await page.screenshot({ path: `${CAPTURAS}/rueda-${foto}.png` });
    };
    for (const [nombre, tipo] of Object.entries(TERRITORIOS)) {
      await abrir(page, nombre);
      await comprobar(nombre, SECTORES[tipo]);
    }
    await abrir(page, 'Países Nórdicos');
    const reforzar = page.locator('.sector', { hasText: 'Reforzar' }).locator('.letrero');
    if ('hasTouch' in opciones) await reforzar.tap();
    else await reforzar.click();
    await expect(page.getByRole('spinbutton')).toHaveValue('4');
    await quieta(page);
    await comprobar('cuántas', SECTORES.cantidad);

    await test.step('con el mapa arrastrado hasta un borde sigue entera', async () => {
      const { width } = opciones.viewport;
      const y = opciones.viewport.height * 0.35;
      for (const [de, a] of [
        [0.05, 0.95],
        [0.95, 0.05],
        [0.95, 0.05],
      ] as const) {
        await page.mouse.move(width * de, y);
        await page.mouse.down();
        await page.mouse.move(width * a, y, { steps: 5 });
        await page.mouse.up();
        await quieta(page);
        await comprobar(`arrastrada ${de}`, SECTORES.cantidad);
      }
    });
    await contexto.close();
  });
}

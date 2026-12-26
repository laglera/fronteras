import { expect } from '@playwright/test';
import { conSonido, NOMBRES } from '../ayudas/oido';
import { misTerritorios } from '../ayudas/conquistas';
import { PUBLICACION } from '../ayudas/entorno';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test.skip(!PUBLICACION, 'Solo con el montaje de publicación: npm run e2e:publicacion');

test('las cabeceras, la caché y las direcciones de sala son las debidas', async ({ request }) => {
  const portada = await request.get('/');
  const cabeceras = portada.headers();
  expect(cabeceras['content-security-policy']).toContain("default-src 'none'");
  expect(cabeceras).toMatchObject({
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'same-origin',
    'x-robots-tag': 'noindex',
  });
  // Quien vuelve recibe siempre la última versión.
  expect(cabeceras['cache-control']).toContain('must-revalidate');
  const html = await portada.text();
  expect(await (await request.get('/p/ABCDEF')).text()).toBe(html);

  const codigo = /\/assets\/[^"]+\.js/.exec(html)![0];
  expect((await request.get(codigo)).headers()['cache-control']).toContain('immutable');
  const perdido = await request.get('/assets/no-esta.js');
  expect(perdido.status()).toBe(404);
  expect(perdido.headers()['cache-control']).not.toContain('immutable');
  expect((await request.get('/api/nada')).status()).toBe(404);
});

test('las cabeceras de seguridad no estorban al juego ni al sonido', async ({ browser }) => {
  const contexto = await browser.newContext(ESCRITORIO);
  await conSonido(contexto);
  const ana = await Persona.enContexto(contexto, 'Ana');
  await empezarPartida([ana], 1);
  await ana.esperarTurno();
  await ana.elegir(misTerritorios(ana.vista)[0]!);
  const preparados = async () =>
    new Set(
      await ana.page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((r) => r.name)
          .filter((n) => n.endsWith('.mp3')),
      ),
    ).size;
  await expect.poll(preparados).toBe(NOMBRES.size);
  // Lo que bloquean las cabeceras sale en la consola como error.
  comprobarLimpieza([ana]);
});

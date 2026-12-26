import { LIMITES } from '@fronteras/shared';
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

test('quien crea demasiadas partidas seguidas lo lee en el inicio, y su vecino sigue creando', async ({
  browser,
  request,
}) => {
  const casa = { 'CF-Connecting-IP': '203.0.113.7' };
  for (let i = 0; i < LIMITES.partidasCreadas.porConexion; i++) {
    // Una cabecera inventada no cambia nada.
    const headers = { ...casa, 'X-Conexion': `198.51.100.${i}` };
    expect((await request.post('/api/partidas', { headers })).status()).toBe(201);
  }
  const crear = async (extraHTTPHeaders: Record<string, string>) => {
    const pagina = await (await browser.newContext({ ...ESCRITORIO, extraHTTPHeaders })).newPage();
    await pagina.goto('/');
    await pagina.getByLabel('Tu apodo').fill('Ana');
    await pagina.getByRole('button', { name: 'Jugar con amigos' }).click();
    return pagina;
  };
  await expect((await crear(casa)).getByRole('alert')).toHaveText(
    'Has creado muchas partidas seguidas. Espera unos minutos o únete a una con su código.',
  );
  const vecino = await crear({ 'CF-Connecting-IP': '203.0.113.8' });
  await expect(vecino.getByRole('button', { name: 'Añadir un bot' })).toBeVisible();
});

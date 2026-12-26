import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEMA_JUEGO } from '@fronteras/shared';
import { describe, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/api/[[ruta]]';

const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), 'utf8');
const configuracion = (ruta: string) =>
  JSON.parse(leer(ruta).replace(/^\s*\/\/.*$/gm, '')) as Record<string, unknown>;

const DIRECCION = 'https://fronterasgame.pages.dev';
const partidas = () => ({ fetch: vi.fn(async (_: Request) => new Response('de las partidas')) });

describe('la función de /api', () => {
  it('pasa a las partidas lo que llega a la dirección del juego', async () => {
    const PARTIDAS = partidas();
    const request = new Request(`${DIRECCION}/api/partidas`, { method: 'POST' });
    const respuesta = await onRequest({
      request,
      env: { PARTIDAS, ANFITRION: 'fronterasgame.pages.dev' },
    });
    expect(await respuesta.text()).toBe('de las partidas');
    expect(PARTIDAS.fetch.mock.calls[0]![0]).toMatchObject({ url: request.url, method: 'POST' });
  });

  it('apunta quién lo pide con lo que dice Cloudflare, no con lo que diga el navegador', async () => {
    const PARTIDAS = partidas();
    const pedir = async (headers: HeadersInit) => {
      const request = new Request(`${DIRECCION}/api/partidas`, { method: 'POST', headers });
      await onRequest({ request, env: { PARTIDAS } });
      return PARTIDAS.fetch.mock.lastCall![0].headers.get('X-Conexion');
    };
    expect(await pedir({ 'CF-Connecting-IP': '203.0.113.7', 'X-Conexion': '198.51.100.1' })).toBe(
      '203.0.113.7',
    );
    // Sin ella, el servidor lo cuenta todo como una sola conexión.
    expect(await pedir({ 'X-Conexion': '198.51.100.1' })).toBe('');
  });

  it('desde la dirección propia de cada publicación no se llega a las partidas', async () => {
    const PARTIDAS = partidas();
    const request = new Request('https://1a2b3c4d.fronterasgame.pages.dev/api/partidas');
    const respuesta = await onRequest({
      request,
      env: { PARTIDAS, ANFITRION: 'fronterasgame.pages.dev' },
    });
    expect(respuesta.status).toBe(404);
    expect(PARTIDAS.fetch).not.toHaveBeenCalled();
  });

  it('en una vista previa no hay partidas', async () => {
    const respuesta = await onRequest({ request: new Request(`${DIRECCION}/api/partidas`), env: {} });
    expect(respuesta.status).toBe(404);
  });
});

describe('lo que se publica', () => {
  it('las partidas no tienen ninguna dirección propia', () => {
    const servidor = configuracion('../../server/wrangler.jsonc');
    expect(servidor).toMatchObject({
      name: 'fronteras-partidas',
      workers_dev: false,
      preview_urls: false,
    });
    expect(servidor).not.toHaveProperty('routes');
    expect(servidor).not.toHaveProperty('route');
  });

  it('solo la web publicada llega a las partidas; las vistas previas, no', () => {
    const { name, env } = configuracion('../wrangler.jsonc') as {
      name: string;
      env: Record<'production' | 'preview', { services: unknown[]; vars: object }>;
    };
    expect(name).toBe('fronterasgame');
    expect(env.production.services).toEqual([
      { binding: 'PARTIDAS', service: 'fronteras-partidas' },
    ]);
    expect(env.production.vars).toEqual({ ANFITRION: 'fronterasgame.pages.dev' });
    expect(env.preview).toEqual({ services: [], vars: {} });
  });

  it('la función solo se ejecuta en /api, y los buscadores no indexan la web', () => {
    expect(JSON.parse(leer('../public/_routes.json'))).toEqual({
      version: 1,
      include: ['/api/*'],
      exclude: [],
    });
    expect(leer('../public/_headers')).toContain('X-Robots-Tag: noindex');
    const html = leer('../index.html');
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain(LEMA_JUEGO);
  });
});

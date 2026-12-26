import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const puertoWeb = Number(process.env.PUERTO_WEB ?? 5173);
const puertoServidor = Number(process.env.PUERTO_SERVIDOR ?? 8787);

/** Dirección donde se publica el juego, por ejemplo `https://ejemplo.com`. */
const urlPublica = process.env.URL_PUBLICA;

/**
 * Imagen que se ve al compartir el enlace. Las redes solo admiten una dirección absoluta: sin
 * `URL_PUBLICA` no se pone ninguna.
 */
function imagenParaCompartir(): Plugin {
  const propiedades = (url: string): Record<string, string> => ({
    'og:url': new URL('/', url).href,
    'og:image': new URL('/compartir.jpg', url).href,
    'og:image:type': 'image/jpeg',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt':
      'El nombre del juego en letras partidas en varios colores sobre un mapa del mundo, con peones y dos tanques enfrentados',
  });
  return {
    name: 'imagen-para-compartir',
    transformIndexHtml: () =>
      Object.entries(urlPublica ? propiedades(urlPublica) : {}).map(
        ([property, content]): HtmlTagDescriptor => ({
          tag: 'meta',
          attrs: { property, content },
          injectTo: 'head',
        }),
      ),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), imagenParaCompartir()],
  // Los sonidos pequeños no van dentro del código: las cabeceras de seguridad no los dejarían pasar.
  build: { assetsInlineLimit: 0 },
  server: {
    port: puertoWeb,
    strictPort: true,
    proxy: { '/api': { target: `http://localhost:${puertoServidor}`, ws: true } },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/preparacion.ts'],
  },
});

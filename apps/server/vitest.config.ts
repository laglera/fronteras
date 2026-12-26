import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const proyecto = (name: string, main: string, include: string, bindings = {}) => ({
  plugins: [
    cloudflareTest({ main, wrangler: { configPath: './wrangler.jsonc' }, miniflare: { bindings } }),
  ],
  test: { name, include: [include] },
});

export default defineConfig({
  test: {
    projects: [
      // El mismo Worker, con un motor de reglas mínimas para provocar cada caso.
      proyecto('servidor', './test/worker.ts', 'test/*.test.ts', { SIN_LIMITES: 'si' }),
      // El Worker tal como se publica.
      proyecto('completa', './src/index.ts', 'test/completa/*.test.ts', {
        SIN_LIMITES: 'si',
      }),
      // Los límites de partidas, que en las demás pruebas están quitados.
      proyecto('limites', './test/worker.ts', 'test/limites/*.test.ts'),
    ],
  },
});

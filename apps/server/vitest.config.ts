import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const proyecto = (name: string, main: string, include: string) => ({
  plugins: [cloudflareTest({ main, wrangler: { configPath: './wrangler.jsonc' } })],
  test: { name, include: [include] },
});

export default defineConfig({
  test: {
    projects: [
      // El mismo Worker, con un motor de reglas mínimas para provocar cada caso.
      proyecto('servidor', './test/worker.ts', 'test/*.test.ts'),
      // El Worker tal como se publica.
      proyecto('completa', './src/index.ts', 'test/completa/*.test.ts'),
    ],
  },
});

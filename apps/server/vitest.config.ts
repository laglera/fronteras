import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      // El mismo Worker, con un motor de reglas mínimas.
      main: './test/worker.ts',
      wrangler: { configPath: './wrangler.jsonc' },
    }),
  ],
});

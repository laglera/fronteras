import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const puertoWeb = Number(process.env.PUERTO_WEB ?? 5173);
const puertoServidor = Number(process.env.PUERTO_SERVIDOR ?? 8787);

export default defineConfig({
  plugins: [react(), tailwindcss()],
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

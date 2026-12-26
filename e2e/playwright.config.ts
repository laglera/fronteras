import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { PUBLICACION, PUERTOS, URL_WEB } from './ayudas/entorno';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const estado = fileURLToPath(new URL('.estado', import.meta.url));

const env = {
  PUERTO_WEB: String(PUERTOS.web),
  PUERTO_SERVIDOR: String(PUERTOS.servidor),
  PUERTO_INSPECTOR: String(PUERTOS.inspector),
};

/** Una partida entera dura varios minutos: conviene ejecutar los archivos de uno en uno. */
export default defineConfig({
  testDir: './pruebas',
  outputDir: './test-results',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: {
    baseURL: URL_WEB,
    headless: true,
    screenshot: 'only-on-failure',
    actionTimeout: 8_000,
    navigationTimeout: 20_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        // Permite usar un Chromium ya instalado en lugar del que descarga Playwright.
        launchOptions: { executablePath: process.env.CHROMIUM, args: ['--mute-audio'] },
      },
    },
    // Para estos dos hay una tanda corta: `npm run e2e:navegadores`. A WebKit solo lo calla `silenciar`, que se aplica a los tres.
    { name: 'webkit', use: { browserName: 'webkit' } },
    {
      name: 'firefox',
      use: {
        browserName: 'firefox',
        launchOptions: { firefoxUserPrefs: { 'media.volume_scale': '0.0' } },
      },
    },
  ],
  webServer: PUBLICACION
    ? {
        // Lo mismo que se publica: la web compilada, su función y el Worker de las partidas.
        command:
          `rm -rf "${estado}" && npm run build && cd apps/web && npx wrangler pages dev ` +
          `-c wrangler.jsonc -c ../server/wrangler.jsonc --persist-to "${estado}" ` +
          `--port ${PUERTOS.web} --inspector-port ${PUERTOS.inspector}`,
        cwd: raiz,
        port: PUERTOS.web,
        reuseExistingServer: false,
        timeout: 90_000,
      }
    : [
        {
          // Con el estado vacío no reaparecen partidas de una ejecución anterior.
          command: `rm -rf "${estado}" && npm run dev -w @fronteras/server -- --persist-to "${estado}"`,
          cwd: raiz,
          env,
          port: PUERTOS.servidor,
          reuseExistingServer: false,
          timeout: 60_000,
        },
        {
          command: 'npm run dev -w @fronteras/web',
          cwd: raiz,
          env,
          port: PUERTOS.web,
          // Cada pestaña que se cierra deja una traza del proxy que no indica ningún fallo.
          stderr: 'ignore',
          reuseExistingServer: false,
          timeout: 60_000,
        },
      ],
});

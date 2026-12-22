import { test as base } from '@playwright/test';

/** Al acabar cada prueba se cierran sus pestañas: si no, seguirían jugando durante las demás. */
export const test = base.extend<{ cerrarPestanas: void }>({
  cerrarPestanas: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((c) => c.close()));
    },
    { auto: true },
  ],
});

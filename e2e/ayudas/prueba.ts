import { test as base } from '@playwright/test';
import { silenciar } from './oido';

export const test = base.extend<{ cerrarPestanas: void }, { contextos: void }>({
  /** Al acabar cada prueba se cierran sus pestañas: si no, seguirían jugando durante las demás. */
  cerrarPestanas: [
    async ({ browser }, use) => {
      await use();
      await Promise.all(browser.contexts().map((c) => c.close()));
    },
    { auto: true },
  ],
  /** Lo que tienen en común todas las ventanas: ninguna suena por los altavoces. */
  contextos: [
    async ({ browser, browserName }, use) => {
      const abrir = browser.newContext.bind(browser);
      browser.newContext = async (opciones) => {
        const contexto = await abrir({
          ...opciones,
          // Firefox no imita un móvil: se queda con su tamaño y con los toques.
          ...(browserName === 'firefox' && { isMobile: undefined }),
        });
        await contexto.addInitScript(silenciar);
        return contexto;
      };
      await use();
    },
    { auto: true, scope: 'worker' },
  ],
});

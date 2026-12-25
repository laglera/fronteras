import { expect } from '@playwright/test';
import { frontera, tropasNuevas } from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

declare global {
  interface Window {
    toquesReales: number;
  }
}

/** Los toques que ha recibido la página desde la última vez que se preguntó. */
const contar = (p: Persona) =>
  p.page.evaluate(() => {
    const n = window.toquesReales;
    window.toquesReales = 0;
    return n;
  });

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['un móvil', MOVIL],
] as const) {
  test(`conquistar cuesta 2 toques y reforzar, 3, en ${aparato}`, async ({ browser }) => {
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    // Aquí se cuentan los toques necesarios, no los de quien prefiere acercarse antes.
    ana.punteria = true;
    await ana.page.addInitScript(() => {
      window.toquesReales = 0;
      window.addEventListener('pointerdown', () => window.toquesReales++, true);
    });
    await empezarPartida([ana], 3);
    await ana.esperarAtaques();
    // Es la primera partida: el aviso sigue puesto y no debe costar toques.
    await expect(ana.page.getByRole('button', { name: 'Entendido' })).toBeVisible();

    await contar(ana);
    // Todas las que quedan, que es lo que se propone.
    await ana.elegir(frontera(ana));
    await ana.pulsarOrden('Reforzar');
    await ana.pulsarOrden(/^Reforzar \d+$/);
    await expect.poll(() => tropasNuevas(ana.vista)).toBe(0);
    ana.anotarCambio();
    const reforzar = await contar(ana);
    await ana.foto(`toques-tras-reforzar-${ana.movil ? 'movil' : 'escritorio'}`);

    // Lo que se propone es el precio justo.
    const destino = (await ana.activos())[0]!;
    await ana.elegir(destino);
    await ana.pulsarOrden(/^Conquistar cuesta \d+, hay \d+ libres?$/);
    await expect.poll(() => ana.vista.territorios[destino].dueno).toBe(ana.jugadorId);
    const conquistar = await contar(ana);
    await ana.foto(`toques-tras-conquistar-${ana.movil ? 'movil' : 'escritorio'}`);

    console.log(`  en ${aparato}: reforzar, ${reforzar}; conquistar, ${conquistar}`);
    expect({ reforzar, conquistar }).toEqual({ reforzar: 3, conquistar: 2 });
    expect(ana.porTeclado).toBe(0);
    comprobarLimpieza([ana]);
  });
}

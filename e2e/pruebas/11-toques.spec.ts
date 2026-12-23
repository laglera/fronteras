import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { frontera } from '../ayudas/pronostico';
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
  test(`reclutar cuesta 2 toques y conquistar, otros 2, en ${aparato}`, async ({ browser }) => {
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await ana.page.addInitScript(() => {
      window.toquesReales = 0;
      window.addEventListener('pointerdown', () => window.toquesReales++, true);
    });
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const origen = frontera(ana);
    // Es la primera partida: el aviso sigue puesto y no debe costar toques.
    await expect(ana.page.getByRole('button', { name: 'Entendido' })).toBeVisible();

    await contar(ana);
    // Todas las que caben, que es lo que se propone.
    await ana.elegir(origen);
    await ana.pulsarOrden(/^Reclutar \d+ \d+ de oro$/);
    await expect.poll(() => ana.vista.territorios[origen].reclutadasEsteTurno).toBeGreaterThan(0);
    ana.anotarCambio();
    const reclutar = await contar(ana);
    await ana.foto(`toques-tras-reclutar-${ana.movil ? 'movil' : 'escritorio'}`);

    const destino = (await ana.activos())[0]!;
    await ana.elegir(destino);
    await ana.pulsarOrden(/^Atacar con \d+$|^Reclutar \d+ y atacar/);
    await expect.poll(() => ana.vista.territorios[destino].dueno).toBe(ana.jugadorId);
    const atacar = await contar(ana);
    await ana.foto(`toques-tras-atacar-${ana.movil ? 'movil' : 'escritorio'}`);

    console.log(`  en ${aparato}: reclutar, ${reclutar}; conquistar, ${atacar}`);
    expect({ reclutar, atacar }).toEqual({ reclutar: 2, atacar: 2 });
    expect(ana.porTeclado).toBe(0);
    comprobarLimpieza([ana]);
  });
}

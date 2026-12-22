import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { ataquesPosibles, frontera } from '../ayudas/pronostico';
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
  test(`reclutar 4 cuesta 5 toques y atacar, 3, en ${aparato}`, async ({ browser }) => {
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await ana.page.addInitScript(() => {
      window.toquesReales = 0;
      window.addEventListener('pointerdown', () => window.toquesReales++, true);
    });
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const origen = frontera(ana);
    // Es la primera partida: los avisos de cada paso siguen puestos y no deben costar toques.
    await expect(ana.page.getByRole('button', { name: 'Entendido' })).toBeVisible();

    await contar(ana);
    await ana.reclutar([{ territorio: origen, tropas: 4 }]);
    await ana.comprobarPaso('Atacar');
    const reclutar = await contar(ana);
    await ana.foto(`toques-tras-reclutar-${ana.movil ? 'movil' : 'escritorio'}`);

    // Con todas las tropas, que es lo que se propone.
    const { accion } = ataquesPosibles(ana.vista).findLast((a) => a.accion.origen === origen)!;
    await ana.ordenar(accion);
    const atacar = await contar(ana);
    await ana.foto(`toques-tras-atacar-${ana.movil ? 'movil' : 'escritorio'}`);

    console.log(`  en ${aparato}: reclutar 4 e ir a atacar, ${reclutar}; atacar, ${atacar}`);
    expect({ reclutar, atacar }).toEqual({ reclutar: 5, atacar: 3 });
    expect(ana.porTeclado).toBe(0);
    comprobarLimpieza([ana]);
  });
}

import type { TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { conquistables, misTerritorios, tropasNuevas } from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`los avisos de la primera partida salen una vez y no estorban, en ${aparato}`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const entendido = ana.page.getByRole('button', { name: 'Entendido' });
    /** El cuadro que rodea al texto y al botón: junto a un territorio o, en el móvil, al pie. */
    const aviso = ana.page.locator('.cuadro, .aviso-pie').filter({ has: entendido });

    /** Está entero en la pantalla y no tapa ningún territorio de los que hay que tocar. */
    const noEstorba = async (titulo: string, porTocar: readonly TerritorioId[]) => {
      await expect(aviso).toHaveCount(1);
      await expect(aviso).toBeVisible();
      await expect(aviso).toContainText(titulo);
      expect(porTocar.length).toBeGreaterThan(0);
      // El mapa tarda un momento en encuadrar los territorios propios.
      for (const id of porTocar) await ana.puntoDe(id);
      await ana.foto(`aviso-ronda-${ana.vista.ronda}-${ana.movil ? 'movil' : 'escritorio'}`);
      const cuadro = (await aviso.boundingBox())!;
      const barra = (await ana.barra.boundingBox())!;
      const cabecera = (await ana.page.locator('main > header').boundingBox())!;
      expect(cuadro.x).toBeGreaterThanOrEqual(0);
      expect(cuadro.x + cuadro.width).toBeLessThanOrEqual(ana.page.viewportSize()!.width);
      expect(cuadro.y + cuadro.height).toBeLessThanOrEqual(barra.y);
      for (const id of porTocar) {
        const t = (await ana.territorio(id).locator('.pastilla').boundingBox())!;
        expect(t.y, `${id} está a la vista`).toBeGreaterThan(cabecera.y + cabecera.height);
        expect(t.y + t.height, `${id} está a la vista`).toBeLessThan(barra.y);
        const tapado =
          t.x < cuadro.x + cuadro.width &&
          cuadro.x < t.x + t.width &&
          t.y < cuadro.y + cuadro.height &&
          cuadro.y < t.y + t.height;
        expect(tapado, `el aviso tapa ${id}`).toBe(false);
      }
    };

    await test.step('en la primera ronda se va al tocar un territorio y no vuelve', async () => {
      expect(await ana.activos()).toEqual([]);
      await noEstorba('En la primera ronda no se puede atacar.', misTerritorios(ana.vista));
      await ana.elegir(misTerritorios(ana.vista)[0]!);
      await expect(entendido).toHaveCount(0);
      await ana.cerrarRueda();
      await expect(entendido).toHaveCount(0);
    });

    await test.step('tampoco al recargar', async () => {
      const desde = ana.mensajes.length;
      await ana.page.reload();
      await ana.esperarMensaje('vista', desde);
      await ana.barra.waitFor();
      // Con las tropas por poner ya a la vista, el aviso habría salido a la vez.
      await expect(ana.porPoner(tropasNuevas(ana.vista))).toBeVisible();
      await expect(entendido).toHaveCount(0);
    });

    await test.step('«Cómo se juega» se abre, se cierra y puede repetir el aviso', async () => {
      const abrir = ana.page.getByRole('button', { name: 'Cómo se juega' });
      const ayuda = ana.panel('Cómo se juega');
      await ana.pulsar(abrir);
      for (const regla of TEXTOS.reglas) await expect(ayuda).toContainText(regla);
      await ana.foto(`como-se-juega-${ana.movil ? 'movil' : 'escritorio'}`);
      await ana.cerrarPanel('Cómo se juega');
      await ana.pulsar(abrir);
      await ayuda.waitFor();
      await ana.page.keyboard.press('Escape');
      await expect(ayuda).toHaveCount(0);

      await ana.pulsar(abrir);
      await ana.pulsar(ayuda.getByRole('button', { name: 'Repetir el aviso del primer turno' }));
      await expect(ayuda).toHaveCount(0);
      await expect(aviso).toBeVisible();
      await ana.pulsar(entendido);
      await expect(entendido).toHaveCount(0);
    });

    await test.step('en la segunda sale el de la primera conquista', async () => {
      await ana.esperarAtaques();
      const brillan = conquistables(ana.vista);
      await noEstorba('Toca un territorio que brille', brillan);
      await ana.elegir(brillan[0]!);
      await expect(entendido).toHaveCount(0);
    });
    comprobarLimpieza([ana]);
  });
}

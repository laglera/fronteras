import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, PASOS, Persona, type Paso } from '../ayudas/persona';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`los avisos de la primera partida salen una vez y no estorban, en ${aparato}`, async ({
    browser,
  }) => {
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const { capital } = ana.jugador(ana.jugadorId!);
    const entendido = ana.page.getByRole('button', { name: 'Entendido' });
    /** El cuadro que rodea al texto y al botón: junto a un territorio o, en el móvil, al pie. */
    const aviso = ana.page.locator('.cuadro, .aviso-pie').filter({ has: entendido });
    const textos: string[] = [];

    /** Está entero en la pantalla y no tapa ningún territorio de los que hay que tocar. */
    const noEstorba = async (paso: Paso) => {
      await expect(aviso).toHaveCount(1);
      await expect(aviso).toBeVisible();
      textos.push(await aviso.innerText());
      const activos = await ana.activos();
      expect(activos.length).toBeGreaterThan(0);
      for (const id of activos) {
        // El mapa tarda un momento en encuadrar los territorios del paso.
        await expect
          .poll(() => ana.puntoDe(id), { message: `se puede tocar ${id} con el aviso puesto` })
          .not.toBeNull();
      }
      await ana.foto(`aviso-${paso.toLowerCase()}-${ana.movil ? 'movil' : 'escritorio'}`);
      const cuadro = (await aviso.boundingBox())!;
      const barra = (await ana.barra.boundingBox())!;
      expect(cuadro.x).toBeGreaterThanOrEqual(0);
      expect(cuadro.x + cuadro.width).toBeLessThanOrEqual(ana.page.viewportSize()!.width);
      expect(cuadro.y + cuadro.height).toBeLessThanOrEqual(barra.y);
      for (const id of activos) {
        const t = (await ana.territorio(id).locator('.pastilla').boundingBox())!;
        const tapado =
          t.x < cuadro.x + cuadro.width &&
          cuadro.x < t.x + t.width &&
          t.y < cuadro.y + cuadro.height &&
          cuadro.y < t.y + t.height;
        expect(tapado, `el aviso de ${paso} tapa ${id}`).toBe(false);
      }
    };

    await test.step('reclutar: se va al hacer lo que dice', async () => {
      await noEstorba('Reclutar');
      await ana.tocarTerritorio(capital!);
      await expect(entendido).toHaveCount(0);
      await ana.pulsar(ana.boton('Deshacer todo'));
      await expect(ana.boton('Ir a atacar')).toBeVisible();
      await expect(entendido).toHaveCount(0);
    });

    await test.step('atacar: también', async () => {
      await ana.irAlPaso('Atacar');
      await noEstorba('Atacar');
      await ana.elegir((await ana.activos())[0]!);
      await expect(entendido).toHaveCount(0);
      await ana.pulsar(ana.boton('Cancelar'));
      await expect(ana.elegido).toHaveCount(0);
      await expect(entendido).toHaveCount(0);
    });

    await test.step('mover: se cierra con «Entendido»', async () => {
      await ana.irAlPaso('Mover');
      await noEstorba('Mover');
      await ana.pulsar(entendido);
      await expect(entendido).toHaveCount(0);
      // Los tres dicen cosas distintas.
      expect(new Set(textos).size).toBe(3);
    });

    const recorrer = async () => {
      for (const paso of PASOS) {
        await ana.irAlPaso(paso);
        // Con los territorios del paso ya brillando, un aviso habría salido a la vez.
        await expect.poll(async () => (await ana.activos()).length).toBeGreaterThan(0);
        await expect(entendido).toHaveCount(0);
      }
    };
    await test.step('no vuelven en los demás pasos ni al recargar', async () => {
      await recorrer();
      const desde = ana.mensajes.length;
      await ana.page.reload();
      await ana.esperarMensaje('vista', desde);
      await ana.barra.waitFor();
      await recorrer();
    });

    await test.step('«Cómo se juega» se abre, se cierra y puede repetir los avisos', async () => {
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
      await ana.pulsar(ayuda.getByRole('button', { name: 'Repetir los avisos de cada paso' }));
      await expect(ayuda).toHaveCount(0);
      await expect(aviso).toBeVisible();
      expect(await aviso.innerText()).toBe(textos.at(-1));
    });
    comprobarLimpieza([ana]);
  });
}

import { TERRITORIO_IDS } from '@fronteras/shared';
import { expect, test } from '@playwright/test';
import { empezarPartida, jugarTurno } from '../ayudas/partida';
import { MOVIL, Persona } from '../ayudas/persona';

test('en el móvil, al llegar mi turno se ven todos mis territorios', async ({ browser }) => {
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarPartida([leo], 3);
  await leo.esperarTurno();
  await jugarTurno(leo, 1);
  await leo.esperar('el turno de otro', () => !leo.leToca);
  await leo.esperarTurno();

  const mios = TERRITORIO_IDS.filter((id) => leo.vista.territorios[id].dueno === leo.jugadorId);
  const tapados = async () => {
    const barra = (await leo.barra.boundingBox())!;
    const fuera: string[] = [];
    for (const id of mios) {
      const caja = (await leo.page.locator(`button[data-territorio="${id}"]`).boundingBox())!;
      const x = caja.x + caja.width / 2;
      const y = caja.y + caja.height / 2;
      if (x < 0 || x > MOVIL.viewport!.width || y < 90 || y > barra.y) fuera.push(id);
    }
    return fuera;
  };
  await expect.poll(tapados, { timeout: 2_000 }).toEqual([]);
  await leo.foto('mapa-movil-en-mi-turno');
});

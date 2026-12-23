import { expect } from '@playwright/test';
import {
  comprobarFinales,
  comprobarLimpieza,
  empezarPartida,
  jugarHastaElFinal,
} from '../ayudas/partida';
import { Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test('dos personas: sin alianzas y hasta el final', async ({ browser }) => {
  test.setTimeout(540_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  const personas = [ana, leo];
  await empezarPartida(personas);

  for (const p of personas) {
    expect(p.vista.jugadores.map((j) => j.esBot)).toEqual([false, false]);
    await p.abrirAlianzas();
    await expect(p.panel('Alianzas')).toContainText(
      'Con dos jugadores no hay alianzas.',
    );
    await expect(p.panel('Alianzas').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
    if (p === ana) await p.foto('dos-sin-alianzas');
    await p.cerrarPanel('Alianzas');
  }

  await jugarHastaElFinal(personas, { ordenesDespues: 5 });
  await comprobarFinales(personas);
  comprobarLimpieza(personas);
});

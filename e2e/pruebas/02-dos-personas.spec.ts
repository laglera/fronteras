import { expect, test } from '@playwright/test';
import {
  comprobarFinales,
  comprobarLimpieza,
  empezarPartida,
  jugarHastaElFinal,
} from '../ayudas/partida';
import { Persona } from '../ayudas/persona';

test('dos personas: sin pactos y hasta el final', async ({ browser }) => {
  test.setTimeout(540_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  const personas = [ana, leo];
  await empezarPartida(personas);

  for (const p of personas) {
    expect(p.vista.jugadores.map((j) => j.esBot)).toEqual([false, false]);
    await p.abrirPactos();
    await expect(p.panel('Pactos')).toContainText(
      'Quedáis dos jugadores, así que ya no hay pactos.',
    );
    await expect(p.panel('Pactos').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
    if (p === ana) await p.foto('dos-sin-pactos');
    await p.cerrarPanel('Pactos');
  }

  await test.step('quien empieza no puede atacar en la primera ronda', async () => {
    const primero = personas.find((p) => p.leToca)!;
    const { capital } = primero.jugador(primero.jugadorId!);
    await primero.elegir(capital!);
    await expect(primero.barra.getByRole('button', { name: /^Atacar/ })).toHaveCount(0);
    await primero.page.keyboard.press('Escape');
  });

  await jugarHastaElFinal(personas, { ordenesDespues: 5 });
  await comprobarFinales(personas);
  comprobarLimpieza(personas);
});

import { TERRITORIO_IDS, VECINOS } from '@fronteras/shared';
import { expect } from '@playwright/test';
import {
  comprobarFinales,
  comprobarLimpieza,
  empezarPartida,
  jugarHastaElFinal,
} from '../ayudas/partida';
import { Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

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
      'Con dos jugadores no hay pactos.',
    );
    await expect(p.panel('Pactos').getByRole('button', { name: /^Proponer/ })).toHaveCount(0);
    if (p === ana) await p.foto('dos-sin-pactos');
    await p.cerrarPanel('Pactos');
  }

  await test.step('quien empieza no puede atacar en la primera ronda', async () => {
    const primero = personas.find((p) => p.leToca)!;
    const motivo = TEXTOS.sinAtaqueEnLaPrimeraRonda;
    await expect(primero.titular).toHaveText(motivo);
    expect(await primero.activos()).toEqual([]);
    // Aun así se puede reclutar, y al tocar a un vecino se explica por qué no se ataca.
    const { capital } = primero.jugador(primero.jugadorId!);
    await primero.reclutar(capital!, 1);
    const vecino = TERRITORIO_IDS.find(
      (id) =>
        primero.vista.territorios[id].dueno !== primero.jugadorId &&
        VECINOS[id].some((v) => primero.vista.territorios[v].dueno === primero.jugadorId),
    )!;
    await primero.elegir(vecino);
    await expect(primero.frase).toHaveText(motivo);
    await expect(primero.boton(/^Atacar|y atacar/)).toHaveCount(0);
    await primero.foto('primera-ronda-sin-ataque');
  });

  await jugarHastaElFinal(personas, { ordenesDespues: 5 });
  await comprobarFinales(personas);
  comprobarLimpieza(personas);
});

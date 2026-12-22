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
    const { capital } = primero.jugador(primero.jugadorId!);
    await primero.marcar([{ territorio: capital!, tropas: 1 }]);
    const desde = primero.mensajes.length;
    await primero.pulsarDeLaBarra('Reclutar 1 e ir a atacar');
    await primero.esperarAplicadas(desde);
    // El paso se salta y se dice por qué.
    await primero.comprobarPaso('Mover');
    await expect(primero.barra.getByText(motivo)).toBeVisible();
    await primero.foto('primera-ronda-sin-ataque');
    // Volver a él tampoco lleva a un callejón sin explicación.
    await primero.irAlPaso('Atacar');
    await expect(primero.titular).toHaveText(motivo);
    expect(await primero.activos()).toEqual([]);
    await primero.irAlPaso('Mover');
    expect((await primero.activos()).length).toBeGreaterThan(0);
  });

  await jugarHastaElFinal(personas, { ordenesDespues: 5 });
  await comprobarFinales(personas);
  comprobarLimpieza(personas);
});

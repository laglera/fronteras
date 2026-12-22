import { expect } from '@playwright/test';
import {
  comprobarFinales,
  comprobarLimpieza,
  empezarPartida,
  jugarHastaElFinal,
} from '../ayudas/partida';
import { Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test('tres personas: un bot ocupa el cuarto puesto', async ({ browser }) => {
  test.setTimeout(560_000);
  const personas = [
    await Persona.nueva(browser, 'Ana'),
    await Persona.nueva(browser, 'Leo'),
    await Persona.nueva(browser, 'Eva'),
  ];
  const [ana] = personas as [Persona];
  await empezarPartida(personas, 0, async () => {
    await expect(ana.page.getByText('un bot ocupará el cuarto puesto')).toBeVisible();
    await expect(ana.page.getByRole('listitem').filter({ hasText: 'Lo ocupará un bot' })).toHaveCount(1);
  });
  for (const p of personas) {
    expect(p.vista.jugadores).toHaveLength(4);
    expect(p.vista.jugadores.filter((j) => j.esBot)).toHaveLength(1);
    await expect(
      p.page.getByRole('list', { name: 'Jugadores' }).getByText('Bot', { exact: true }),
    ).toHaveCount(1);
  }

  await jugarHastaElFinal(personas, { ordenesDespues: 3 });
  await comprobarFinales(personas);
  comprobarLimpieza(personas);
});

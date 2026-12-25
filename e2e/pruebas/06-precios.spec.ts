import { MAPA, TERRITORIO_IDS, VECINOS } from '@fronteras/shared';
import { expect } from '@playwright/test';
import {
  conquistables,
  conquistasPosibles,
  fronterasAbiertas,
  GUARNICION,
  motivoEsperado,
  tropasNuevas,
} from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Los números del mapa: uno por territorio, el de sus tropas. */
const numeros = (p: Persona): Promise<Record<string, string>> =>
  p.mapa
    .locator('button[data-territorio] .pastilla')
    .evaluateAll((pastillas) =>
      Object.fromEntries(
        pastillas.map((e) => [
          e.closest<HTMLElement>('[data-territorio]')!.dataset.territorio!,
          e.textContent!.replace(/\D/g, ''),
        ]),
      ),
    );

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`brilla lo que se puede conquistar y solo se leen las tropas, en ${aparato}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 1);
    let vistos = 0;
    for (let turno = 0; turno < 3; turno++) {
      await ana.esperarTurno();
      const alcanzables = conquistables(ana.vista);
      expect(await ana.activos()).toEqual(alcanzables);
      expect(await numeros(ana)).toEqual(
        Object.fromEntries(TERRITORIO_IDS.map((id) => [id, String(ana.vista.territorios[id].tropas)])),
      );
      await expect(ana.porPoner(tropasNuevas(ana.vista))).toBeVisible();
      await ana.foto(`precios-${ana.movil ? 'movil' : 'escritorio'}-${turno}`);
      vistos += alcanzables.length;
      for (const id of alcanzables) {
        // En un móvil no caben todos a la vez.
        if (!ana.movil) expect(await ana.puntoDe(id), `${MAPA[id].nombre} se puede tocar`).not.toBeNull();
      }
      await jugarTurno(ana, 6);
    }
    expect(vistos).toBeGreaterThan(1);
    comprobarLimpieza([ana]);
  });
}

test('si no llegan las tropas se dice cuántas faltan y no se puede atacar', async ({ browser }) => {
  test.setTimeout(240_000);
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarAtaques();
  // Sin tropas nuevas, algún vecino queda fuera de alcance.
  const [propia] = conquistasPosibles(ana.vista);
  await ana.reforzar(propia!.origen, tropasNuevas(ana.vista));
  const caros = fronterasAbiertas(ana.vista).filter(
    (o) => !conquistables(ana.vista).includes(o.destino),
  );
  expect(caros.length).toBeGreaterThan(0);
  for (const destino of new Set(caros.map((o) => o.destino))) {
    // Se propone el origen que más cerca queda del precio.
    const [mejor] = caros
      .filter((o) => o.destino === destino)
      .sort(
        (a, b) =>
          b.maximo - a.maximo ||
          VECINOS[destino].indexOf(a.origen) - VECINOS[destino].indexOf(b.origen),
      );
    await ana.elegir(destino);
    await ana.comprobarMotivo(`Conquistar cuesta ${mejor!.coste}`, motivoEsperado(ana.vista, mejor!));
  }
  await ana.foto('faltan-tropas');
  comprobarLimpieza([ana]);
});

test('se pueden enviar tropas de más, y el resultado no hay que cerrarlo', async ({ browser }) => {
  test.setTimeout(240_000);
  const ana = await Persona.nueva(browser, 'Ana');
  // Con dos jugadores se reciben más tropas y sobran para enviar de más.
  await empezarPartida([ana], 1);
  await ana.esperarAtaques();
  const resultado = ana.mapa.getByText(/^Has conquistado/);

  await test.step('el precio no cambia con la cantidad y las de más se quedan allí', async () => {
    const { origen, destino, coste } = conquistasPosibles(ana.vista).find((o) => o.maximo > o.coste)!;
    await ana.atacar({ origen, destino, tropas: coste + 1 });
    expect(ana.vista.territorios[destino].tropas).toBe(GUARNICION + 1);
    expect(ana.vista.territorios[destino].agotadas).toBe(GUARNICION + 1);
    await ana.foto('resultado-en-el-mapa');
  });

  await test.step('el resultado se va con el siguiente toque, que ya cuenta', async () => {
    await expect(resultado).toBeVisible();
    // El toque que lo cierra no puede ser el final de un doble clic.
    await ana.page.waitForTimeout(650);
    await ana.elegir(ana.conquistas[0]!.origen);
    await expect(ana.rueda).toHaveCount(1);
    await expect(resultado).toHaveCount(0);
    await ana.cerrarRueda();
  });

  await test.step('y si no se toca nada, se va solo', async () => {
    let otra = conquistasPosibles(ana.vista)[0];
    for (let turno = 0; turno < 3 && !otra; turno++) {
      await ana.terminarTurno();
      await ana.esperarTurno();
      otra = conquistasPosibles(ana.vista)[0];
    }
    expect(otra, 'queda algo más que conquistar').toBeDefined();
    await ana.atacar({ origen: otra!.origen, destino: otra!.destino, tropas: otra!.coste });
    await expect(resultado).toHaveCount(0, { timeout: 9_000 });
  });
  comprobarLimpieza([ana]);
});

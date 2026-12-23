import { MAPA, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import {
  conquistables,
  conquistasPosibles,
  costeDe,
  fraseEsperada,
  fronterasAbiertas,
  porColocar,
} from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Los precios que se leen en el mapa. */
async function precios(p: Persona): Promise<Record<string, string>> {
  return p.mapa
    .locator('button:has([data-coste])')
    .evaluateAll((botones) =>
      Object.fromEntries(
        botones.map((b) => [
          (b as HTMLElement).dataset.territorio!,
          b.querySelector('[data-coste]')!.textContent!,
        ]),
      ),
    );
}

const esperados = (p: Persona, ids: readonly TerritorioId[]) =>
  Object.fromEntries(ids.map((id) => [id, `Cuesta ${costeDe(p.vista, id)}`]));

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`brilla lo que se puede conquistar y se lee su precio, en ${aparato}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 1);
    let vistos = 0;
    for (let turno = 0; turno < 4; turno++) {
      await ana.esperarTurno();
      const alcanzables = conquistables(ana.vista);
      expect(await ana.activos()).toEqual(alcanzables);
      expect(await precios(ana)).toEqual(esperados(ana, alcanzables));
      await expect(ana.page.locator('main > header')).toContainText(
        new RegExp(`Por colocar\\s*${porColocar(ana.vista)}`),
      );
      await ana.foto(`precios-${ana.movil ? 'movil' : 'escritorio'}-${turno}`);
      vistos += alcanzables.length;
      for (const id of alcanzables) {
        // En un móvil no caben todos a la vez.
        if (!ana.movil) expect(await ana.puntoDe(id), `${MAPA[id].nombre} se puede tocar`).not.toBeNull();
      }
      await jugarTurno(ana, 4);
    }
    expect(vistos).toBeGreaterThan(1);
    comprobarLimpieza([ana]);
  });
}

test('si no llegan las tropas se dice cuántas faltan y no se puede atacar', async ({ browser }) => {
  test.setTimeout(240_000);
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  // Sin nada por colocar, algún vecino queda fuera de alcance.
  const [propia] = conquistasPosibles(ana.vista);
  await ana.colocar(propia!.origen, porColocar(ana.vista));
  const caros = fronterasAbiertas(ana.vista).filter(
    (o) => !conquistables(ana.vista).includes(o.destino),
  );
  expect(caros.length).toBeGreaterThan(0);
  for (const destino of new Set(caros.map((o) => o.destino))) {
    // Se propone el origen que más cerca queda del precio.
    const [mejor] = caros
      .filter((o) => o.destino === destino)
      .sort((a, b) => b.maximo - a.maximo);
    await ana.elegir(destino);
    await expect(ana.frase).toHaveText(fraseEsperada(ana.vista, mejor!));
    await expect(ana.boton(/onquistar$/)).toHaveCount(0);
  }
  await ana.foto('faltan-tropas');
  comprobarLimpieza([ana]);
});

test('se pueden enviar tropas de más, y el resultado no hay que cerrarlo', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const resultado = ana.mapa.getByText(/^Has conquistado/);

  await test.step('el precio no cambia con la cantidad y las de más se quedan allí', async () => {
    const { origen, destino, coste } = conquistasPosibles(ana.vista).find((o) => o.maximo > o.coste)!;
    await ana.atacar({ origen, destino, tropas: coste + 1 });
    expect(ana.vista.territorios[destino].tropas).toBe(MAPA[destino].poblacion + 1);
    expect(ana.vista.territorios[destino].agotadas).toBe(MAPA[destino].poblacion + 1);
    await ana.foto('resultado-en-el-mapa');
  });

  await test.step('el resultado se va con el siguiente toque, que ya cuenta', async () => {
    await expect(resultado).toBeVisible();
    // El toque que lo cierra no puede ser el final de un doble clic.
    await ana.page.waitForTimeout(650);
    await ana.elegir(ana.conquistas[0]!.origen);
    await expect(ana.tarjeta).toBeVisible();
    await expect(resultado).toHaveCount(0);
    await ana.cerrarTarjeta();
  });

  await test.step('y si no se toca nada, se va solo', async () => {
    const otra = conquistasPosibles(ana.vista)[0];
    expect(otra, 'queda algo más que conquistar').toBeDefined();
    await ana.atacar({ origen: otra!.origen, destino: otra!.destino, tropas: otra!.coste });
    await expect(resultado).toHaveCount(0, { timeout: 9_000 });
  });
  comprobarLimpieza([ana]);
});

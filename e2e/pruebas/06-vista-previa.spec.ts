import { motor } from '@fronteras/engine';
import { MAPA, TERRITORIO_IDS, type VistaPartida } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { ataquesPosibles, comprobarEtiqueta, fraseEsperada, frontera } from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';

/** Gana seguro y, aun así, no puede quedarse el territorio. */
const sinOcupacion = (vista: VistaPartida) =>
  ataquesPosibles(vista).find(
    (a) => a.previa.victoria === 'segura' && a.previa.ocupacion === 'imposible',
  );

/** Ataque que pierde pero deja al defensor sin apenas tropas, para que el siguiente gane. */
const desgaste = (vista: VistaPartida) =>
  ataquesPosibles(vista)
    .filter((a) => a.previa.ocupacion === 'imposible' && a.previa.tropasDefensoras > 1)
    .sort(
      (a, b) =>
        b.previa.ataque.max / b.previa.defensa.min - a.previa.ataque.max / a.previa.defensa.min,
    )[0];

/** Toca cada territorio que brilla y compara con el motor todas las etiquetas que salen. */
async function compararEtiquetas(p: Persona, vistas: Set<string>): Promise<void> {
  await p.irAlPaso('Atacar');
  const posibles = ataquesPosibles(p.vista);
  const origenes = TERRITORIO_IDS.filter((id) => posibles.some((a) => a.accion.origen === id));
  expect(await p.activos()).toEqual(origenes);
  for (const origen of origenes) {
    await p.elegir(origen);
    await expect(p.titular).toHaveText(`Elige a quién atacas desde ${MAPA[origen].nombre}.`);
    const destinos = TERRITORIO_IDS.filter((id) =>
      posibles.some((a) => a.accion.origen === origen && a.accion.destino === id),
    );
    expect(await p.activos()).toEqual(destinos);
    for (const destino of destinos) {
      const etiqueta = await comprobarEtiqueta(p, origen, destino);
      vistas.add(etiqueta.replace(/[\d\s%,]+/g, ' ').trim());
      expect(await p.puntoDe(destino), `${MAPA[destino].nombre} se puede tocar`).not.toBeNull();
    }
    await p.foto(`etiquetas-${p.movil ? 'movil' : 'escritorio'}-${origen}`);
    await p.pulsar(p.boton('Cancelar'));
  }
}

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`las etiquetas del mapa dicen lo que calcula el motor, en ${aparato}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 1);
    const vistas = new Set<string>();
    for (let turno = 0; turno < 4; turno++) {
      await ana.esperarTurno();
      // En la primera ronda, quien empieza no puede atacar.
      if (ataquesPosibles(ana.vista).length) await compararEtiquetas(ana, vistas);
      await jugarTurno(ana, 4);
    }
    console.log(`  etiquetas vistas: ${[...vistas].join(' / ')}`);
    expect(vistas.size).toBeGreaterThan(1);
    comprobarLimpieza([ana]);
  });
}

test('se distingue vencer de conquistar y se acierta', async ({ browser }) => {
  test.setTimeout(400_000);
  const ana = await Persona.nueva(browser, 'Ana');
  let comprobada = false;
  for (let sala = 0; sala < 4 && !comprobada; sala++) {
    await empezarPartida([ana], 1);
    for (let turno = 0; turno < 4 && !comprobada; turno++) {
      await ana.esperarTurno();
      for (let i = 0; i < 8 && !ana.terminada; i++) {
        const claro = sinOcupacion(ana.vista);
        if (claro) {
          const { accion, previa } = claro;
          await ana.preparar(accion);
          await expect(ana.titular).toHaveText(/^Vencerías, pero te faltan? \d+ tropas? para quedárte/);
          await ana.foto('vencer-sin-conquistar');
          // La cuenta completa queda a un toque.
          await ana.pulsar(ana.boton('Más detalles'));
          const detalles = ana.panel(MAPA[accion.destino].nombre);
          await expect(detalles.getByRole('heading', { name: 'Cálculo del ataque' })).toBeVisible();
          await expect(detalles).toContainText(`Guarnición que exige${previa.guarnicionNecesaria}`);
          await expect(detalles).toContainText(
            new RegExp(`Para ocupar seguro${previa.tropasParaOcupacionSegura} tropas?`),
          );
          await ana.foto('calculo-del-ataque');
          await ana.cerrarPanel(MAPA[accion.destino].nombre);
          await ana.pulsar(ana.boton('Cancelar'));
          await ana.pulsar(ana.boton('Cancelar'));

          await ana.ordenar(accion);
          await ana.foto('vencer-sin-conquistar-resultado');
          expect(ana.ataques.at(-1)!.informe.resultado).toBe('victoriaSinOcupacion');
          expect(ana.vista.territorios[accion.destino].tropas).toBe(0);
          expect(ana.vista.territorios[accion.destino].dueno).not.toBe(ana.jugadorId);
          comprobada = true;
          break;
        }
        const accion = desgaste(ana.vista)?.accion ?? motor.elegirAccionBot(ana.vista);
        if (accion.tipo === 'terminarTurno') break;
        await ana.ordenar(accion);
      }
      if (!comprobada) await ana.terminarTurno();
    }
  }
  expect(comprobada, 'se ha visto una victoria sin conquista').toBe(true);
  comprobarLimpieza([ana]);
});

test('la frase sigue a la cantidad y el resultado no hay que cerrarlo', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const origen = frontera(ana);
  await ana.reclutar([{ territorio: origen, tropas: 4 }]);

  const posibles = ataquesPosibles(ana.vista).filter((a) => a.accion.origen === origen);
  const { accion } = posibles.at(-1)!;
  await test.step('cada cantidad tiene su pronóstico', async () => {
    await ana.preparar(accion);
    for (const { accion: a, previa } of posibles.filter((x) => x.accion.destino === accion.destino)) {
      await ana.poner(a.tropas);
      await expect(ana.titular).toHaveText(fraseEsperada(previa, a.destino));
    }
  });

  await test.step('el resultado se va con el siguiente toque, que ya cuenta', async () => {
    await ana.pulsar(ana.boton('Cancelar'));
    await ana.pulsar(ana.boton('Cancelar'));
    await ana.ordenar({ ...accion, tropas: 1 });
    await ana.foto('resultado-en-el-mapa');
    const { informe } = ana.ataques.at(-1)!;
    const resultado = ana.mapa.getByText(/^(Has conquistado|Has vencido|Te han rechazado)/);
    await expect(resultado).toBeVisible();
    await expect(ana.titular).toHaveText('Elige desde dónde atacas.');
    // El toque que lo cierra no puede ser el final de un doble clic.
    await ana.page.waitForTimeout(650);
    await ana.elegir(accion.origen);
    await expect(ana.titular).toHaveText(`Elige a quién atacas desde ${MAPA[accion.origen].nombre}.`);
    await expect(resultado).toHaveCount(0);
    expect(informe.origen).toBe(accion.origen);
  });

  await test.step('y si no se toca nada, se va solo', async () => {
    await ana.pulsar(ana.boton('Cancelar'));
    await ana.ordenar({ ...accion, tropas: 1 });
    await expect(ana.mapa.getByText(/^(Has conquistado|Has vencido|Te han rechazado)/)).toHaveCount(0, {
      timeout: 9_000,
    });
    await expect(ana.titular).toHaveText('Elige desde dónde atacas.');
  });
  comprobarLimpieza([ana]);
});

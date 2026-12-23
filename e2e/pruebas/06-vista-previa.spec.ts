import { motor } from '@fronteras/engine';
import { MAPA, TERRITORIO_IDS, VECINOS, type VistaPartida } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import {
  ataquesPosibles,
  comprobarEtiqueta,
  conquistables,
  esperadoContra,
  fraseEsperada,
  frontera,
  type Ataque,
} from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';

/** Si la tarjeta deja elegir cuántas tropas se envían: solo cuando puede servir de algo. */
const seElige = (vista: VistaPartida, { origen, destino }: Ataque) =>
  ['ya', 'suerte'].includes(esperadoContra(vista, origen, destino)!.alcance);

/** Gana seguro y, aun así, no puede quedarse el territorio. */
const sinOcupacion = (vista: VistaPartida) =>
  ataquesPosibles(vista).find(
    (a) =>
      a.previa.victoria === 'segura' &&
      a.previa.ocupacion === 'imposible' &&
      seElige(vista, a.accion),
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
  const posibles = ataquesPosibles(p.vista);
  const origenes = TERRITORIO_IDS.filter((id) => posibles.some((a) => a.accion.origen === id));
  // Sin nada elegido brilla lo que se puede conquistar, y no brilla nada más.
  const brillan = await p.activos();
  expect(brillan).toEqual(expect.arrayContaining(conquistables(p.vista)));
  for (const id of brillan.filter((b) => !conquistables(p.vista).includes(b))) {
    // Las tropas nuevas también pueden atacar desde donde no quedaban libres.
    const cerca = VECINOS[id].filter((v) => p.vista.territorios[v].dueno === p.jugadorId);
    expect(cerca.some((v) => !origenes.includes(v)), `${MAPA[id].nombre} brilla sin motivo`).toBe(true);
  }
  for (const origen of origenes) {
    await p.elegir(origen);
    const destinos = TERRITORIO_IDS.filter((id) =>
      posibles.some((a) => a.accion.origen === origen && a.accion.destino === id),
    );
    expect(await p.activos()).toEqual(expect.arrayContaining(destinos));
    for (const destino of destinos) {
      const etiqueta = await comprobarEtiqueta(p, origen, destino);
      vistas.add(etiqueta.replace(/[\d\s%,]+/g, ' ').trim());
      expect(await p.puntoDe(destino), `${MAPA[destino].nombre} se puede tocar`).not.toBeNull();
    }
    await p.foto(`etiquetas-${p.movil ? 'movil' : 'escritorio'}-${origen}`);
    await p.cerrarTarjeta();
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
          await ana.prepararAtaque(accion);
          await expect(ana.frase).toContainText(/^Vencerías, pero te faltan? \d+ tropas? para quedárte/);
          await ana.foto('vencer-sin-conquistar');
          // La cuenta completa queda a un toque.
          await ana.pulsar(ana.boton('Detalles'));
          const detalles = ana.panel(MAPA[accion.destino].nombre);
          await expect(detalles.getByRole('heading', { name: 'Cálculo del ataque' })).toBeVisible();
          await expect(detalles).toContainText(`Guarnición que exige${previa.guarnicionNecesaria}`);
          await expect(detalles).toContainText(
            new RegExp(`Para ocupar seguro${previa.tropasParaOcupacionSegura} tropas?`),
          );
          await ana.foto('calculo-del-ataque');
          await ana.cerrarPanel(MAPA[accion.destino].nombre);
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
  await ana.reclutar(origen, 4);

  const posibles = ataquesPosibles(ana.vista).filter((a) => seElige(ana.vista, a.accion));
  expect(posibles.length, 'hay un ataque en el que elegir la cantidad').toBeGreaterThan(0);
  const { accion } = posibles.at(-1)!;
  await test.step('cada cantidad tiene su pronóstico', async () => {
    await ana.prepararAtaque(accion);
    for (const { accion: a, previa } of posibles.filter(
      (x) => x.accion.destino === accion.destino && x.accion.origen === accion.origen,
    )) {
      await ana.poner(a.tropas);
      await expect
        .poll(async () => (await ana.frase.innerText()).split('\n')[0])
        .toMatch(fraseEsperada(previa, a.destino));
    }
  });

  const resultado = ana.mapa.getByText(/^(Has conquistado|Has vencido|Te han rechazado)/);
  await test.step('el resultado se va con el siguiente toque, que ya cuenta', async () => {
    await ana.atacar({ ...accion, tropas: 1 });
    await ana.foto('resultado-en-el-mapa');
    await expect(resultado).toBeVisible();
    // El toque que lo cierra no puede ser el final de un doble clic.
    await ana.page.waitForTimeout(650);
    await ana.elegir(accion.origen);
    await expect(ana.tarjeta).toBeVisible();
    await expect(resultado).toHaveCount(0);
  });

  await test.step('y si no se toca nada, se va solo', async () => {
    await ana.atacar({ ...accion, tropas: 1 });
    await expect(resultado).toHaveCount(0, { timeout: 9_000 });
  });
  comprobarLimpieza([ana]);
});

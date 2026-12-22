import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS, type Accion, type VistaPartida } from '@fronteras/shared';
import { expect, test } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { Persona } from '../ayudas/persona';

type Ataque = Extract<Accion, { tipo: 'atacar' }>;

/** Todos los ataques que se pueden dar ahora, con lo que se espera de ellos. */
function ataques(vista: VistaPartida) {
  return TERRITORIO_IDS.flatMap((origen) => {
    const { atacar } = motor.opcionesTerritorio(vista, vista.yo, origen);
    return atacar.destinos
      .filter((d) => !d.motivo)
      .flatMap(({ territorio: destino }) =>
        Array.from({ length: atacar.maximo }, (_, i) => {
          const accion: Ataque = { tipo: 'atacar', origen, destino, tropas: i + 1 };
          const r = motor.vistaPreviaCombate(vista, vista.yo, accion);
          return r.ok ? [{ accion, previa: r.previa }] : [];
        }).flat(),
      );
  });
}

/** Gana casi seguro y, aun así, no puede quedarse el territorio. */
const sinOcupacion = (vista: VistaPartida) =>
  ataques(vista).find((a) => a.previa.victoria === 'segura' && a.previa.ocupacion === 'imposible');

/** Ataque que pierde pero deja al defensor sin apenas tropas, para que el siguiente gane. */
const desgaste = (vista: VistaPartida) =>
  ataques(vista)
    .filter((a) => a.previa.ocupacion === 'imposible' && a.previa.tropasDefensoras > 1)
    .sort((a, b) => b.previa.ataque.max / b.previa.defensa.min - a.previa.ataque.max / a.previa.defensa.min)[0];

test('la vista previa distingue ganar de ocupar y acierta', async ({ browser }) => {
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
          const { origen, destino, tropas } = claro.accion;
          await ana.preparar(claro.accion);
          const p = await ana.leerPronostico();
          expect(p).toMatchObject({ ganar: 100, ocupar: 0 });
          expect(p.titular).toMatch(/^Ganas, pero no puedes quedárte(lo|la|los)$/);
          expect(p.explicacion).toContain(
            `exige ${claro.previa.guarnicionNecesaria} tropas y te quedarían menos.`,
          );
          await ana.foto('ganar-sin-ocupar');
          await ana.barra.getByRole('button', { name: 'Ver el cálculo' }).click();
          await ana.panel('Cálculo del ataque').waitFor();
          await ana.foto('calculo-del-ataque');
          await ana.cerrarPanel('Cálculo del ataque');
          await ana.page.keyboard.press('Escape');
          await ana.page.keyboard.press('Escape');

          await ana.ordenar(claro.accion);
          await ana.foto('ganar-sin-ocupar-informe');
          expect(ana.ataques.at(-1)!.informe).toMatchObject({
            origen,
            destino,
            enviadas: tropas,
            resultado: 'victoriaSinOcupacion',
          });
          expect(ana.vista.territorios[destino].tropas).toBe(0);
          expect(ana.vista.territorios[destino].dueno).not.toBe(ana.jugadorId);
          comprobada = true;
          break;
        }
        const previo = desgaste(ana.vista);
        if (previo) await ana.ordenar(previo.accion);
        else {
          const accion = motor.elegirAccionBot(ana.vista);
          if (accion.tipo === 'terminarTurno') break;
          await ana.ordenar(accion);
        }
      }
      if (!comprobada) await ana.terminarTurno();
    }
  }
  expect(comprobada, 'se ha visto una victoria sin ocupación').toBe(true);

  // Con el mapa ya movido, cada cifra de la pantalla es la que calcula el motor.
  await test.step('las cifras siguen a la cantidad elegida', async () => {
    const posibles = ataques(ana.vista);
    const mayor = posibles.sort((a, b) => b.accion.tropas - a.accion.tropas)[0];
    if (!mayor) return;
    await ana.preparar(mayor.accion);
    const mismos = posibles.filter(
      (a) => a.accion.origen === mayor.accion.origen && a.accion.destino === mayor.accion.destino,
    );
    for (const { accion, previa } of mismos) {
      const cantidad = ana.barra.getByRole('spinbutton');
      await cantidad.fill(String(accion.tropas));
      await expect(cantidad).toHaveValue(String(accion.tropas));
      const p = await ana.leerPronostico();
      const redondeo = (certeza: string, x: number) =>
        certeza === 'imposible'
          ? 0
          : certeza === 'segura'
            ? 100
            : Math.min(99, Math.max(1, Math.round(x * 100)));
      expect(p.ganar).toBe(redondeo(previa.victoria, previa.probabilidadVictoria));
      expect(p.ocupar).toBe(redondeo(previa.ocupacion, previa.probabilidadOcupacion));
    }
  });
  comprobarLimpieza([ana]);
});

import { motor } from '@fronteras/engine';
import { expect, type Locator } from '@playwright/test';
import {
  conquistasPosibles,
  misTerritorios,
  movimientoPosible,
  tropasNuevas,
} from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Doble clic con el ritmo de una persona, aunque el botón desaparezca con el primero. */
async function dobleClic(p: Persona, boton: Locator, pausaMs: number): Promise<void> {
  const caja = (await (await p.sitioDe(boton)).boundingBox())!;
  const x = caja.x + caja.width / 2;
  const y = caja.y + caja.height / 2;
  await p.page.mouse.click(x, y);
  await p.page.waitForTimeout(pausaMs);
  await p.page.mouse.click(x, y);
}

// Tras cada orden, donde estaba el botón queda otro o el mapa: el segundo clic no debe hacer nada.
for (const [pausaMs, aparato, opciones] of [
  [0, 'escritorio', ESCRITORIO],
  [120, 'escritorio', ESCRITORIO],
  [350, 'escritorio', ESCRITORIO],
  [120, 'móvil', MOVIL],
  [350, 'móvil', MOVIL],
] as const) {
  test(`un doble clic con ${pausaMs} ms de pausa hace una sola cosa, en ${aparato}`, async ({
    browser,
  }) => {
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    // Con dos jugadores se reciben más tropas: da para reforzar, conquistar y que sobre algo.
    await empezarPartida([ana], 1);
    await ana.esperarAtaques();
    const antes = ana.enviados.length;
    const pulsarDosVeces = async (nombre: string | RegExp, ordenes = 1) => {
      await ana.leerBoton();
      const desde = ana.mensajes.length;
      await dobleClic(ana, ana.boton(nombre), pausaMs);
      await ana.esperarAplicadas(desde, ordenes);
      expect(ana.leToca).toBe(true);
    };

    let refuerza = false;
    await test.step('Reforzar pone las tropas una vez', async () => {
      // Lejos de lo que se va a conquistar después.
      await ana.prepararRefuerzo(misTerritorios(ana.vista)[0]!, 1);
      await pulsarDosVeces('Reforzar 1');
    });

    await test.step('Conquistar ataca una vez y deja el resultado a la vista', async () => {
      // La que gasta menos tropas nuevas: tiene que quedar alguna para el final.
      const [barata] = conquistasPosibles(ana.vista).sort(
        (a, b) => a.coste - a.libres - (b.coste - b.libres),
      );
      const { origen, destino, coste, libres } = barata!;
      refuerza = coste > libres;
      const { boton, ordenes } = await ana.prepararConquista({ origen, destino, tropas: coste });
      await pulsarDosVeces(boton, ordenes);
      await ana.foto(`doble-clic-en-conquistar-${pausaMs}-${ana.movil ? 'movil' : 'escritorio'}`);
      await ana.comprobarResultado(ana.ultimaConquista(0));
      await expect(ana.elegido).toHaveCount(0);
    });

    await test.step('Mover mueve una vez', async () => {
      const { origen, destino } = movimientoPosible(ana.vista)!;
      await ana.prepararMovimiento({ tipo: 'mover', origen, destino, tropas: 1 });
      await pulsarDosVeces('Mover 1');
      await expect(ana.elegido).toHaveCount(0);
    });

    await test.step('Terminar pregunta por las tropas nuevas que quedan y no se contesta solo', async () => {
      expect(tropasNuevas(ana.vista)).toBeGreaterThan(0);
      await ana.leerBoton();
      await dobleClic(ana, ana.boton('Terminar turno'), pausaMs);
      await expect(ana.boton('Terminar igualmente')).toBeVisible();
      expect(ana.leToca).toBe(true);
    });

    const turno = ana.vista.turno.numero;
    const desde = ana.mensajes.length;
    await dobleClic(ana, ana.boton('Terminar igualmente'), pausaMs);
    await ana.esperarAplicadas(desde);
    // Alguna vez, el bot gana en ese turno y ya no hay otro.
    await ana.esperar(
      'que juegue el siguiente',
      () => ana.terminada || ana.vista.turno.numero > turno + 1,
      70_000,
    );
    expect(ana.enviados.slice(antes).flatMap((m) => m.accion?.tipo ?? [])).toEqual([
      'reforzar',
      ...(refuerza ? ['reforzar'] : []),
      'atacar',
      'mover',
      'terminarTurno',
    ]);
    comprobarLimpieza([ana]);
  });
}

test('dos pestañas con el mismo jugador comparten sitio y no duplican órdenes', async ({
  browser,
}) => {
  const ana = await Persona.nueva(browser, 'Ana');
  const codigo = await empezarPartida([ana], 1);
  const segunda = await Persona.enContexto(ana.page.context(), 'Ana, segunda pestaña');
  await segunda.page.goto(`/p/${codigo}`);
  await segunda.barra.waitFor();
  expect(segunda.jugadorId).toBe(ana.jugadorId);
  expect(segunda.sala!.participantes).toHaveLength(2);
  const pestanas = [ana, segunda];

  await ana.esperarTurno();
  await segunda.esperar('el mismo turno', () => segunda.leToca);
  const accion = motor.elegirAccionBot(ana.vista, 1);
  await ana.ordenar(accion);
  await segunda.esperar('la orden dada en la otra', () => segunda.version === ana.version);
  expect(segunda.vista).toEqual(ana.vista);

  await test.step('terminar el turno a la vez en las dos', async () => {
    const turno = ana.vista.turno.numero;
    const desde = pestanas.map((p) => p.mensajes.length);
    const pregunta = tropasNuevas(ana.vista) > 0;
    if (pregunta) for (const p of pestanas) await p.pulsarOrden('Terminar turno');
    const botones = pestanas.map((p) => p.boton(pregunta ? 'Terminar igualmente' : 'Terminar turno'));
    for (const boton of botones) await expect(boton).toBeEnabled();
    // Con una cita a la misma hora: si no, la primera deja a la segunda sin botón que pulsar.
    const cita = Date.now() + 400;
    await Promise.all(
      botones.map((boton) =>
        boton.evaluate(
          (el, hora) =>
            new Promise<void>((listo) =>
              setTimeout(() => {
                (el as HTMLElement).click();
                listo();
              }, hora - Date.now()),
            ),
          cita,
        ),
      ),
    );
    for (const [i, p] of pestanas.entries()) {
      await p.esperar('el turno siguiente', () => p.vista.turno.numero > turno);
      const mios = p
        .eventos(desde[i])
        .filter((e) => e.tipo === 'turnoTerminado' && e.jugadorId === ana.jugadorId);
      expect(mios).toHaveLength(1);
      await expect(p.boton(/^Terminar/)).toHaveCount(0);
    }
    // A la pestaña que llega tarde se le explica, si es que ha llegado a enviar la orden.
    const rechazos = pestanas.flatMap((p, i) => p.errores(desde[i]).map((e) => e.codigo));
    console.log(`  rechazos: ${rechazos.join(', ') || 'ninguno'}`);
    expect(rechazos.length).toBeLessThanOrEqual(1);
    for (const r of rechazos) expect(r).toBe('versionAntigua');
  });

  await segunda.page.close();
  await ana.esperarTurno();
  expect(ana.sala!.participantes.find((p) => p.id === ana.jugadorId)!.conectado).toBe(true);
  for (const p of pestanas) {
    expect(p.fallos).toEqual([]);
    expect(p.fugas).toEqual([]);
  }
});

import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS } from '@fronteras/shared';
import { expect, type Locator } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { ataquesPosibles, frontera, porReclutar } from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';

/** Doble clic con el ritmo de una persona, aunque el botón desaparezca con el primero. */
async function dobleClic(p: Persona, boton: Locator, pausaMs: number): Promise<void> {
  const caja = (await boton.boundingBox())!;
  const x = caja.x + caja.width / 2;
  const y = caja.y + caja.height / 2;
  await p.page.mouse.click(x, y);
  await p.page.waitForTimeout(pausaMs);
  await p.page.mouse.click(x, y);
}

const combates = (p: Persona) =>
  p.eventos().filter((e) => e.tipo === 'combate' && e.informe.atacante === p.jugadorId);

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
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const origen = frontera(ana);
    const pulsarDosVeces = async (nombre: string | RegExp) => {
      await ana.leerBoton();
      const desde = ana.mensajes.length;
      await dobleClic(ana, ana.boton(nombre), pausaMs);
      await ana.esperarAplicadas(desde);
      expect(ana.leToca).toBe(true);
    };

    await test.step('Reclutar compra una vez', async () => {
      await ana.elegir(origen);
      await ana.poner(2);
      await pulsarDosVeces(/^Reclutar 2 /);
    });

    await test.step('Atacar ataca una vez y deja el resultado a la vista', async () => {
      const ataque = ataquesPosibles(ana.vista).findLast((a) => a.accion.origen === origen)!.accion;
      const { boton } = await ana.prepararAtaque({ ...ataque, tropas: 1 });
      await pulsarDosVeces(new RegExp(`^${boton}\\b`));
      await ana.foto(`doble-clic-en-atacar-${pausaMs}-${ana.movil ? 'movil' : 'escritorio'}`);
      await ana.comprobarResultado(ana.ultimoCombate(0));
      await expect(ana.elegido).toHaveCount(0);
    });

    await test.step('Mover mueve una vez', async () => {
      const [mueve] = TERRITORIO_IDS.filter((id) => ana.vista.territorios[id].dueno === ana.jugadorId)
        .map((id) => ({ id, ...motor.opcionesTerritorio(ana.vista, ana.jugadorId!, id).mover }))
        .filter((o) => !o.motivo);
      const destino = mueve!.destinos[0]!;
      await ana.prepararMovimiento({ tipo: 'mover', origen: mueve!.id, destino, tropas: 1 });
      await pulsarDosVeces('Mover 1');
      await expect(ana.elegido).toHaveCount(0);
    });

    await test.step('Terminar pregunta por el oro que queda y no se contesta solo', async () => {
      expect(porReclutar(ana.vista)).toBeGreaterThanOrEqual(3);
      await ana.leerBoton();
      await dobleClic(ana, ana.boton('Terminar turno'), pausaMs);
      await expect(ana.boton('Terminar igualmente')).toBeVisible();
      expect(ana.leToca).toBe(true);
    });

    const turno = ana.vista.turno.numero;
    const desde = ana.mensajes.length;
    await dobleClic(ana, ana.boton('Terminar igualmente'), pausaMs);
    await ana.esperarAplicadas(desde);
    await ana.esperar('que juegue el siguiente', () => ana.vista.turno.numero > turno + 1, 70_000);
    expect(ana.enviados.flatMap((m) => m.accion?.tipo ?? [])).toEqual([
      'reclutar',
      'atacar',
      'mover',
      'terminarTurno',
    ]);
    expect(combates(ana)).toHaveLength(1);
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
  const accion = motor.elegirAccionBot(ana.vista);
  await ana.ordenar(accion);
  await segunda.esperar('la orden dada en la otra', () => segunda.version === ana.version);
  expect(segunda.vista).toEqual(ana.vista);

  await test.step('terminar el turno a la vez en las dos', async () => {
    const turno = ana.vista.turno.numero;
    const desde = pestanas.map((p) => p.mensajes.length);
    const pregunta = porReclutar(ana.vista) >= 3;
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

import { motor } from '@fronteras/engine';
import { expect, type Locator } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { Persona } from '../ayudas/persona';
import { ataquesPosibles, frontera } from '../ayudas/pronostico';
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

// El botón principal cambia de función sin moverse: el segundo clic no debe hacer lo siguiente.
for (const pausaMs of [0, 120, 350]) {
  test(`un doble clic con ${pausaMs} ms de pausa hace una sola cosa`, async ({ browser }) => {
    const ana = await Persona.nueva(browser, 'Ana');
    await empezarPartida([ana], 3);
    await ana.esperarTurno();
    const origen = frontera(ana);
    const pulsarDosVeces = async (nombre: string, ordenes: number) => {
      await ana.leerBoton();
      const desde = ana.mensajes.length;
      await dobleClic(ana, ana.boton(nombre), pausaMs);
      if (ordenes) await ana.esperarAplicadas(desde, ordenes);
      else ana.anotarCambio();
    };

    await test.step('Reclutar e ir a atacar no se salta el ataque', async () => {
      await ana.marcar([{ territorio: origen, tropas: 2 }]);
      await pulsarDosVeces('Reclutar 2 e ir a atacar', 1);
      await ana.comprobarPaso('Atacar');
    });

    await test.step('Atacar ataca una vez y deja el resultado a la vista', async () => {
      const ataque = ataquesPosibles(ana.vista).find((a) => a.accion.origen === origen)!.accion;
      await ana.preparar(ataque);
      await pulsarDosVeces('Atacar', 1);
      await ana.foto(`doble-clic-en-atacar-${pausaMs}`);
      await ana.comprobarResultado(ana.ultimoCombate(0));
      await ana.comprobarPaso('Atacar');
    });

    await test.step('Ir a mover no termina el turno', async () => {
      await pulsarDosVeces('Ir a mover', 0);
      await ana.comprobarPaso('Mover');
    });

    await test.step('Mover tampoco', async () => {
      const destino = motor.opcionesTerritorio(ana.vista, ana.jugadorId!, origen).mover.destinos[0]!;
      await ana.preparar({ tipo: 'mover', origen, destino, tropas: 1 });
      await pulsarDosVeces('Mover', 1);
      await ana.comprobarPaso('Mover');
      expect(ana.leToca).toBe(true);
    });

    const turno = ana.vista.turno.numero;
    await pulsarDosVeces('Terminar turno', 1);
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
    const botones = pestanas.map((p) => p.boton('Terminar turno'));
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
      await expect(p.boton('Terminar turno')).toHaveCount(0);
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

import { motor } from '@fronteras/engine';
import { TERRITORIO_IDS, type Accion } from '@fronteras/shared';
import { expect, test, type Locator } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { Persona } from '../ayudas/persona';

/** Doble clic con el ritmo de una persona, aunque el botón desaparezca con el primero. */
async function dobleClic(p: Persona, boton: Locator, pausaMs: number): Promise<void> {
  const caja = (await boton.boundingBox())!;
  const x = caja.x + caja.width / 2;
  const y = caja.y + caja.height / 2;
  await p.page.mouse.click(x, y);
  await p.page.waitForTimeout(pausaMs);
  await p.page.mouse.click(x, y);
}

/** El ataque posible con más tropas desde el principio. */
function primerAtaque(p: Persona): Extract<Accion, { tipo: 'atacar' }> {
  const [mejor] = TERRITORIO_IDS.flatMap((origen) => {
    const { atacar } = motor.opcionesTerritorio(p.vista, p.jugadorId!, origen);
    const destino = atacar.destinos.find((d) => !d.motivo)?.territorio;
    return atacar.motivo || !destino ? [] : [{ origen, destino, tropas: atacar.maximo }];
  }).sort((a, b) => b.tropas - a.tropas);
  return { tipo: 'atacar', ...mejor!, tropas: 1 };
}

const combates = (p: Persona, desde: number) =>
  p.eventos(desde).filter((e) => e.tipo === 'combate' && e.informe.atacante === p.jugadorId);

for (const pausaMs of [0, 120]) {
  test(`un doble clic con ${pausaMs} ms de pausa da la orden una vez`, async ({ browser }) => {
    const ana = await Persona.nueva(browser, 'Ana');
    await empezarPartida([ana], 3);
    await ana.esperarTurno();

    const ataque = primerAtaque(ana);
    await ana.preparar(ataque);
    let desde = ana.mensajes.length;
    await dobleClic(ana, ana.botonConfirmar('atacar'), pausaMs);
    await ana.esperar('el combate', () => combates(ana, desde).length > 0);

    const turno = ana.vista.turno.numero;
    const enviadosAntes = ana.enviados.length;
    desde = ana.mensajes.length;
    await dobleClic(ana, ana.barra.getByRole('button', { name: 'Terminar turno' }), pausaMs);
    await ana.esperar('el fin del turno', () => ana.vista.turno.numero > turno);
    await ana.esperar('que juegue el siguiente', () => ana.vista.turno.numero > turno + 1, 70_000);
    expect(ana.enviados.slice(enviadosAntes).map((m) => m.accion?.tipo)).toEqual(['terminarTurno']);
    const mios = ana
      .eventos(desde)
      .filter((e) => e.tipo === 'turnoTerminado' && e.jugadorId === ana.jugadorId);
    expect(mios).toHaveLength(1);
    expect(ana.enviados.filter((m) => m.accion?.tipo === 'atacar')).toHaveLength(1);
    expect(combates(ana, 0)).toHaveLength(1);
    comprobarLimpieza([ana]);
  });
}

// «Seguir» aparece justo donde estaba «Atacar»: el segundo clic cierra el informe del combate.
test.fail('tras un doble clic en Atacar sigue a la vista el resultado', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  await ana.preparar(primerAtaque(ana));
  const desde = ana.mensajes.length;
  await dobleClic(ana, ana.botonConfirmar('atacar'), 120);
  await ana.esperar('el combate', () => combates(ana, desde).length > 0);
  await ana.foto('doble-clic-en-atacar');
  await expect(ana.titular).toHaveText(/^(Has ocupado|Ganas, pero|Tu ataque a)/, { timeout: 2_000 });
});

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
    const botones = pestanas.map((p) => p.barra.getByRole('button', { name: 'Terminar turno' }));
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
      await expect(p.barra.getByRole('button', { name: 'Terminar turno' })).toHaveCount(0);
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

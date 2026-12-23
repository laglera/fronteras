import { BALANCE, MAPA, TERRITORIO_IDS, VECINOS, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida, fronteras } from '../ayudas/partida';
import { alguienPuedeSeguir, MOVIL, Persona } from '../ayudas/persona';
import { ataquesPosibles } from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

/** Los asientos se sortean: con esta cantidad de salas es casi seguro que alguna sirva. */
const SALAS_MAXIMAS = 15;

async function empezarComoVecinos(personas: readonly [Persona, Persona], bots: number) {
  for (let i = 0; i < SALAS_MAXIMAS; i++) {
    await empezarPartida(personas, bots);
    const [a, b] = personas;
    if (fronteras(a.vista, a.jugadorId!, b.jugadorId!).length > 0) return;
  }
  throw new Error('Ninguna sala ha sentado juntas a las dos personas.');
}

test('sin tropas para atacar se dice, y a los socios solo se les nombra a ellos', async ({ browser }) => {
  test.setTimeout(300_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await empezarComoVecinos([ana, leo], 2);
  await ana.esperarTurno([leo]);
  await ana.proponer('Leo', 'noAgresion');
  await leo.responder('Ana', 'Aceptar');
  await ana.esperar('el pacto', () => ana.vista.pactos.length > 0);
  await ana.cerrarPanel('Pactos');

  // Se ataca con todo desde cada frontera, hasta que no queda con qué.
  const desdeLeo = leo.mensajes.length;
  for (;;) {
    const ataque = ataquesPosibles(ana.vista).find((a) => a.accion.tropas === a.maximo);
    if (!ataque) break;
    await ana.ordenar(ataque.accion);
  }
  expect(ana.ataques.length).toBeGreaterThan(0);

  const { territorios } = ana.vista;
  const vecinos = TERRITORIO_IDS.filter(
    (id) =>
      territorios[id].dueno !== ana.jugadorId &&
      VECINOS[id].some((v) => territorios[v].dueno === ana.jugadorId),
  );
  const deLeo = vecinos.filter((id) => territorios[id].dueno === leo.jugadorId);
  expect(deLeo.length).toBeGreaterThan(0);
  expect(vecinos.length).toBeGreaterThan(deLeo.length);
  for (const id of vecinos) {
    await ana.elegir(id);
    await expect(ana.boton(/^Atacar con/)).toHaveCount(0);
    if (deLeo.includes(id)) await expect(ana.frase).toContainText(TEXTOS.socio('Leo'));
    else {
      await expect(ana.tarjeta).not.toContainText(TEXTOS.socio('Leo'));
      // O no hay con qué, o se puede con tropas nuevas.
      await expect(ana.frase).toHaveText(
        new RegExp(`${TEXTOS.sinTropasParaAtacar.source}|^Te faltan? \\d+ tropas?`),
      );
    }
  }
  await ana.foto('motivo-sin-tropas-con-pacto');
  await ana.cerrarTarjeta();

  await test.step('arriba se ve cuánto falta para ganar', async () => {
    const mios = TERRITORIO_IDS.filter((id) => territorios[id].dueno === ana.jugadorId).length;
    await expect(ana.page.getByRole('list', { name: 'Jugadores' })).toContainText(
      `${mios} de ${BALANCE.partida.territoriosParaGanar}`,
    );
  });

  await test.step('los demás leen a quién ha atacado, desde dónde y con cuántas tropas', async () => {
    const { origen, destino, enviadas } = ana.ataques[0]!.informe;
    await leo.esperar('los ataques de Ana', () =>
      leo.eventos(desdeLeo).some((e) => e.tipo === 'combate'),
    );
    await leo.pulsar(leo.page.getByRole('button', { name: /^Crónica/ }));
    await expect(leo.panel('Crónica')).toContainText(
      new RegExp(
        `Ana ha atacado .*${MAPA[destino].nombre} desde .*${MAPA[origen].nombre} con ${enviadas} tropas?`,
      ),
    );
  });
  comprobarLimpieza([ana, leo]);
});

test('al empezar el turno se resume lo ocurrido y se va al tocar', async ({ browser }) => {
  test.setTimeout(300_000);
  const ana = await Persona.nueva(browser, 'Ana', MOVIL);
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  await empezarComoVecinos([ana, leo], 2);
  await alguienPuedeSeguir([ana, leo]);
  const [atacado, atacante] = ana.leToca ? [ana, leo] : [leo, ana];
  const resumen = atacado.page.getByRole('status').filter({ hasText: TEXTOS.resumen });

  // Entre los dos juega un bot, que puede cambiar las fronteras: si no se puede, a la siguiente.
  let destino: TerritorioId | null = null;
  for (let ronda = 1; ronda <= 3 && !destino; ronda++) {
    await atacado.esperarTurno();
    await atacado.terminarTurno();
    await atacante.esperarTurno();
    const ataque = ataquesPosibles(atacante.vista).find(
      ({ accion, maximo }) =>
        accion.tropas === maximo &&
        atacante.vista.territorios[accion.destino].dueno === atacado.jugadorId,
    );
    if (ataque) {
      await atacante.ordenar(ataque.accion);
      destino = ataque.accion.destino;
    }
    await atacante.terminarTurno();
  }
  if (!destino) throw new Error(`${atacante.nombre} no ha podido atacar a ${atacado.nombre}.`);

  await atacado.esperarTurno();
  const { nombre } = MAPA[destino];
  // Los bots pueden haber atacado también: entonces se cuentan juntos.
  await expect(resumen).toContainText(/Has perdido|te ha atacado|Te han atacado/);
  await expect(resumen).toContainText(nombre);
  await atacado.foto('resumen-al-empezar-turno-movil');
  await atacado.tocarTerritorio(atacado.jugador(atacado.jugadorId!).capital!);
  await expect(resumen).toHaveCount(0);
  comprobarLimpieza([ana, leo]);
});

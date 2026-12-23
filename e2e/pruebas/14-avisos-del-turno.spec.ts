import { BALANCE, MAPA, TERRITORIO_IDS, VECINOS, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { conquistasPosibles, misTerritorios } from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida, fronteras } from '../ayudas/partida';
import { alguienPuedeSeguir, MOVIL, Persona } from '../ayudas/persona';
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

test('a un aliado no se le ataca, y los demás se enteran de lo que hago', async ({ browser }) => {
  test.setTimeout(300_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await empezarComoVecinos([ana, leo], 2);
  await ana.esperarTurno([leo]);
  await ana.proponer('Leo');
  await leo.responder('Ana', 'Aceptar');
  await ana.esperar('la alianza', () => ana.vista.pactos.length > 0);
  await ana.cerrarPanel('Alianzas');

  // Se conquista mientras lleguen las tropas.
  const desdeLeo = leo.mensajes.length;
  for (;;) {
    const [o] = conquistasPosibles(ana.vista);
    if (!o) break;
    await ana.atacar({ origen: o.origen, destino: o.destino, tropas: o.coste });
  }
  expect(ana.conquistas.length).toBeGreaterThan(0);
  expect(await ana.activos()).toEqual([]);
  await expect(ana.titular).not.toContainText('Aún puedes conquistar');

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
    await expect(ana.boton(/onquistar$/)).toHaveCount(0);
    if (deLeo.includes(id)) await expect(ana.frase).toHaveText(TEXTOS.aliado('Leo'));
    else await expect(ana.frase).toHaveText(/^Te faltan? \d+ tropas?: cuesta \d+ /);
  }
  await ana.foto('motivo-sin-tropas-con-alianza');
  await ana.cerrarTarjeta();

  await test.step('arriba se ve cuánto falta para ganar', async () => {
    const mios = misTerritorios(ana.vista).length;
    await expect(ana.page.getByRole('list', { name: 'Jugadores' })).toContainText(
      `${mios} de ${BALANCE.partida.territoriosParaGanar}`,
    );
  });

  await test.step('los demás leen qué ha conquistado, desde dónde y con cuántas tropas', async () => {
    const { origen, destino, enviadas } = ana.conquistas[0]!;
    await leo.esperar('las conquistas de Ana', () =>
      leo.eventos(desdeLeo).some((e) => e.tipo === 'conquista'),
    );
    await leo.pulsar(leo.page.getByRole('button', { name: /^Crónica/ }));
    await expect(leo.panel('Crónica')).toContainText(
      new RegExp(
        `Ana (ha conquistado|le ha quitado) ${MAPA[destino].nombre} .*desde ${MAPA[origen].nombre} con ${enviadas} tropas?`,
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
    const o = conquistasPosibles(atacante.vista).find(
      (c) => atacante.vista.territorios[c.destino].dueno === atacado.jugadorId,
    );
    if (o) {
      await atacante.atacar({ origen: o.origen, destino: o.destino, tropas: o.coste });
      destino = o.destino;
    }
    await atacante.terminarTurno();
  }
  if (!destino) throw new Error(`${atacante.nombre} no ha podido conquistar nada de ${atacado.nombre}.`);

  await atacado.esperarTurno();
  const { nombre } = MAPA[destino];
  // Los bots pueden haberle quitado otros: entonces se cuentan juntos.
  await expect(resumen).toContainText('Has perdido');
  await expect(resumen).toContainText(nombre);
  await atacado.foto('resumen-al-empezar-turno-movil');
  await atacado.tocarTerritorio(misTerritorios(atacado.vista)[0]!);
  await expect(resumen).toHaveCount(0);
  comprobarLimpieza([ana, leo]);
});

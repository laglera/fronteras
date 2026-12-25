import { MAPA, TERRITORIO_IDS, territoriosParaGanar, VECINOS, type TerritorioId } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { conquistasPosibles, misTerritorios } from '../ayudas/conquistas';
import { comprobarLimpieza, jugarHasta, sonVecinas } from '../ayudas/partida';
import { MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

test('a un aliado no se le ataca, y los demás se enteran de lo que hago', async ({ browser }) => {
  test.setTimeout(300_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await jugarHasta([ana, leo], 2, (leToca) => {
    const deLeo = (id: TerritorioId) => ana.vista.territorios[id].dueno === leo.jugadorId;
    return (
      leToca === ana &&
      sonVecinas([ana, leo]) &&
      conquistasPosibles(ana.vista).some((o) => !deLeo(o.destino))
    );
  });
  await ana.proponer('Leo');
  await leo.responder('Ana', 'Aceptar');
  await ana.esperar('la alianza', () => ana.vista.pactos.length > 0);
  await ana.cerrarPanel('Alianzas');

  // Se conquista mientras lleguen las tropas.
  const desdeLeo = leo.mensajes.length;
  const desdeAna = ana.conquistas.length;
  for (;;) {
    const [o] = conquistasPosibles(ana.vista);
    if (!o) break;
    await ana.atacar({ origen: o.origen, destino: o.destino, tropas: o.coste });
  }
  expect(ana.conquistas.length).toBeGreaterThan(desdeAna);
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
    await ana.comprobarMotivo(
      /^Conquistar cuesta/,
      deLeo.includes(id) ? TEXTOS.aliado('Leo') : /^Te faltan? \d+ tropas?: cuesta \d+ y desde /,
    );
  }
  await ana.foto('motivo-sin-tropas-con-alianza');
  await ana.cerrarRueda();

  await test.step('arriba se ve cuánto falta para ganar', async () => {
    const mios = misTerritorios(ana.vista).length;
    await expect(ana.page.getByRole('list', { name: 'Jugadores' })).toContainText(
      `${mios} de ${territoriosParaGanar(4)}`,
    );
  });

  await test.step('los demás leen qué ha conquistado, desde dónde y con cuántas tropas', async () => {
    const { origen, destino, enviadas } = ana.conquistas[desdeAna]!;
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
  // Con dos jugadores se encuentran enseguida. Quien puede quitarle algo a la otra lo hace.
  const otra = (p: Persona) => (p === ana ? leo : ana);
  const alcanzable = (p: Persona) =>
    conquistasPosibles(p.vista).find(
      (o) => p.vista.territorios[o.destino].dueno === otra(p).jugadorId,
    );
  // La otra tiene que haber jugado antes, para que haya un turno anterior.
  await jugarHasta([ana, leo], 0, (p) => p.vista.ronda > 1 && alcanzable(p) !== undefined);
  const atacante = ana.leToca ? ana : leo;
  const atacado = otra(atacante);
  const resumen = atacado.page.getByRole('status').filter({ hasText: TEXTOS.resumen });
  const { origen, destino, coste } = alcanzable(atacante)!;
  await atacante.atacar({ origen, destino, tropas: coste });
  await atacante.terminarTurno();

  await atacado.esperarTurno();
  const { nombre } = MAPA[destino];
  await expect(resumen).toContainText('Has perdido');
  await expect(resumen).toContainText(nombre);
  await atacado.foto('resumen-al-empezar-turno-movil');
  await atacado.tocarTerritorio(misTerritorios(atacado.vista)[0]!);
  await expect(resumen).toHaveCount(0);
  comprobarLimpieza([ana, leo]);
});

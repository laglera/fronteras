import { motor } from '@fronteras/engine';
import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  type Accion,
  type EstadoPartida,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { MOVIL, Persona } from '../ayudas/persona';
import { ataquesPosibles, etiquetaEsperada, frontera } from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';
import { TEXTOS } from '../ayudas/textos';

/** Cómo debe quedar la partida tras unas órdenes en las que no interviene el azar. */
function segunElMotor(vista: VistaPartida, acciones: readonly Accion[]): VistaPartida {
  let estado: EstadoPartida = { ...vista, semilla: 0, azar: 0, siguienteId: 0 };
  for (const accion of acciones) {
    const r = motor.aplicarAccion(estado, vista.yo, accion);
    if (!r.ok) throw new Error(r.error.mensaje);
    estado = r.estado;
  }
  return motor.vistaPara(estado, vista.yo);
}

const misTerritorios = (p: Persona) =>
  TERRITORIO_IDS.filter((id) => p.vista.territorios[id].dueno === p.jugadorId);

const ordenes = (p: Persona, desde: number) => p.enviados.slice(desde).flatMap((m) => m.accion ?? []);

test('lo marcado se recluta con una sola orden por territorio', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const { capital, oro } = ana.jugador(ana.jugadorId!);
  const otro = misTerritorios(ana).find((id) => id !== capital)!;

  await test.step('se puede quitar y deshacer sin gastar nada', async () => {
    const desde = ana.enviados.length;
    await ana.marcar([
      { territorio: otro, tropas: 1 },
      { territorio: capital!, tropas: 3 },
    ]);
    await ana.pulsar(ana.boton(`Quitar una tropa de ${MAPA[capital!].nombre}`));
    await ana.comprobarMarcadas(capital!, 2);
    await expect(ana.boton('Reclutar 3 e ir a atacar')).toBeVisible();
    await ana.pulsar(ana.boton('Deshacer todo'));
    await expect(ana.mapa.getByRole('button', { name: /marcadas?/ })).toHaveCount(0);
    await expect(ana.boton('Ir a atacar')).toBeVisible();
    expect(ordenes(ana, desde)).toEqual([]);
    expect(ana.jugador(ana.jugadorId!).oro).toBe(oro);
  });

  await test.step('el número de tropas posibles baja con cada toque y no pasa del oro', async () => {
    const caben = Math.floor(oro / BALANCE.reclutar.oroPorTropa);
    await expect(ana.titular).toHaveText(TEXTOS.quedanPorReclutar(caben));
    await ana.tocarTerritorio(capital!);
    await expect(ana.titular).toHaveText(TEXTOS.quedanPorReclutar(caben - 1));
    await ana.pulsar(ana.boton('Deshacer todo'));
  });

  const antes = ana.vista;
  const desde = ana.enviados.length;
  const marcas = [
    { territorio: capital!, tropas: 4 },
    { territorio: otro, tropas: 1 },
  ];
  await ana.marcar(marcas);
  await ana.foto('tropas-marcadas');
  const respuesta = ana.mensajes.length;
  await ana.pulsarDeLaBarra('Reclutar 5 e ir a atacar');
  await ana.esperarAplicadas(respuesta, 2);
  await ana.comprobarPaso('Atacar');

  const esperadas = marcas.map((m) => ({ tipo: 'reclutar', ...m }) as const);
  expect(ordenes(ana, desde)).toEqual(esperadas);
  const debida = segunElMotor(antes, esperadas);
  expect(ana.vista.jugadores).toEqual(debida.jugadores);
  expect(ana.vista.territorios).toEqual(debida.territorios);
  expect(ana.jugador(ana.jugadorId!).oro).toBe(oro - 5 * BALANCE.reclutar.oroPorTropa);
  comprobarLimpieza([ana]);
});

test('al reclutar se ve lo que las tropas marcadas permitirán atacar', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const origen = frontera(ana);
  const { maximo } = motor.opcionesTerritorio(ana.vista, ana.jugadorId!, origen).reclutar;
  const antes = ana.vista;

  for (const tropas of [1, 2, 3, 4]) {
    await ana.tocarTerritorio(origen);
    await ana.comprobarMarcadas(origen, tropas);
    await expect(ana.barra).toContainText(TEXTOS.marcadasDe(tropas, maximo));
    const despues = segunElMotor(antes, [{ tipo: 'reclutar', territorio: origen, tropas }]);
    // El oro de arriba ya descuenta lo marcado.
    const { oro } = despues.jugadores.find((j) => j.id === despues.yo)!;
    await expect(ana.page.locator('header')).toContainText(new RegExp(`Oro\\s*${oro}\\b`));
    const objetivos = ataquesPosibles(despues).filter(
      ({ accion, maximo }) => accion.origen === origen && accion.tropas === maximo,
    );
    expect(objetivos.length).toBeGreaterThan(0);
    for (const { accion, previa } of objetivos) {
      await expect(
        ana.territorio(accion.destino).getByText(etiquetaEsperada(previa)),
        `${MAPA[accion.destino].nombre} con ${tropas} marcadas`,
      ).toBeVisible();
    }
  }
  await ana.foto('objetivos-al-reclutar');
  comprobarLimpieza([ana]);
});

test('se fortifica desde el paso de reclutar y su oro cuenta', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const { capital } = ana.jugador(ana.jugadorId!);
  const antes = ana.vista;
  await ana.fortificar(capital!);
  expect(ana.vista.territorios).toEqual(
    segunElMotor(antes, [{ tipo: 'fortificar', territorio: capital! }]).territorios,
  );
  // Con lo que queda se recluta lo que dice el motor, ni más ni menos.
  const { maximo } = motor.opcionesTerritorio(ana.vista, ana.jugadorId!, capital!).reclutar;
  await ana.reclutar([{ territorio: capital!, tropas: maximo }]);
  comprobarLimpieza([ana]);
});

test('al fortificar sin oro libre se quitan solo las tropas necesarias de ese territorio', async ({
  browser,
}) => {
  const ana = await Persona.nueva(browser, 'Ana', MOVIL);
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const yo = ana.jugador(ana.jugadorId!);
  const capital = yo.capital!;
  const { oroPorTropa } = BALANCE.reclutar;
  const { oroPorNivel } = BALANCE.fortificar;
  const maximoDe = (id: TerritorioId) =>
    motor.opcionesTerritorio(ana.vista, yo.id, id).reclutar.maximo;
  // Se llena la capital y se gasta en otros lo justo para que no llegue el oro.
  const enCapital = maximoDe(capital);
  const [otro] = misTerritorios(ana).filter((id) => id !== capital && maximoDe(id) > 1);
  let enOtro = 1;
  const libre = () => yo.oro - (enCapital + enOtro) * oroPorTropa;
  while (libre() >= oroPorNivel) enOtro++;
  expect(enOtro, 'cabe en un solo territorio').toBeLessThanOrEqual(maximoDe(otro!));
  const quita = Math.ceil((oroPorNivel - libre()) / oroPorTropa);
  const { height } = (await ana.barra.boundingBox())!;
  await ana.marcar([
    { territorio: otro!, tropas: enOtro },
    { territorio: capital, tropas: enCapital },
  ]);
  await ana.foto('fortificar-quitando-tropas');
  expect((await ana.barra.boundingBox())!.height, 'la barra no crece').toBe(height);
  await ana.pulsarDeLaBarra(
    `Fortificar por ${oroPorNivel} de oro (quita ${quita} ${quita === 1 ? 'tropa' : 'tropas'})`,
  );
  await expect.poll(() => ana.vista.territorios[capital].fortificacion).toBe(1);
  await ana.comprobarMarcadas(capital, enCapital - quita);
  await ana.comprobarMarcadas(otro!, enOtro);
  comprobarLimpieza([ana]);
});

test('las tropas marcadas se reclutan solas antes de que acabe el tiempo', async ({ browser }) => {
  test.setTimeout(240_000);
  const ana = await Persona.nueva(browser, 'Ana', MOVIL);
  await empezarPartida([ana], 1);
  await ana.esperarTurno();
  const { capital } = ana.jugador(ana.jugadorId!);
  const otro = misTerritorios(ana).find((id) => id !== capital)!;
  const marcas = [
    { territorio: capital!, tropas: 2 },
    { territorio: otro, tropas: 1 },
  ];
  const { finTurnoMs } = ana.vistaActual!;
  const enviados = ana.enviados.length;
  const desde = ana.mensajes.length;
  await ana.marcar(marcas);

  const reclutado = () => ana.eventos(desde).filter((e) => e.tipo === 'reclutamiento');
  await ana.esperar('que se recluten solas', () => reclutado().length === 2, 95_000);
  const sobra = finTurnoMs! - Date.now();
  console.log(`  reclutadas con ${(sobra / 1000).toFixed(1)} s por delante`);
  expect(ana.leToca).toBe(true);
  expect(ordenes(ana, enviados)).toEqual(marcas.map((m) => ({ tipo: 'reclutar', ...m })));
  await expect(ana.barra.getByText(TEXTOS.reclutadasPorTiempo)).toBeVisible({ timeout: 1_500 });
  await ana.foto('reclutadas-por-tiempo');

  await ana.esperar('el fin del turno', () => !ana.leToca, 15_000);
  const sucesos = ana.eventos(desde).filter((e) => 'jugadorId' in e && e.jugadorId === ana.jugadorId);
  expect(sucesos.map((e) => e.tipo)).toEqual(['reclutamiento', 'reclutamiento', 'turnoTerminado']);
  await expect(ana.barra.getByText(TEXTOS.sinReclutar)).toHaveCount(0);
  comprobarLimpieza([ana]);
});

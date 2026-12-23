import { motor } from '@fronteras/engine';
import type { Accion, EstadoPartida, VistaPartida } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { conquistasPosibles, misTerritorios, tropasNuevas } from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

/** Cómo debe quedar la partida tras unas órdenes. */
function segunElMotor(vista: VistaPartida, acciones: readonly Accion[]): VistaPartida {
  let estado: EstadoPartida = { ...vista, semilla: 0, siguienteId: 0 };
  for (const accion of acciones) {
    const r = motor.aplicarAccion(estado, vista.yo, accion);
    if (!r.ok) throw new Error(r.error.mensaje);
    estado = r.estado;
  }
  return motor.vistaPara(estado, vista.yo);
}

const enviadas = (p: Persona) => p.enviados.flatMap((m) => m.accion ?? []);

test('las tropas se reparten entre varios territorios y la cuenta baja lo justo', async ({
  browser,
}) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const [uno, otro] = misTerritorios(ana.vista);
  const total = tropasNuevas(ana.vista);
  // Si le han quitado territorios antes de jugar, puede recibir solo 2.
  const primeras = total > 2 ? 2 : 1;
  const quedan = (n: number) =>
    expect(ana.titular).toHaveText(`Tropas nuevas: ${n}`);
  await quedan(total);

  await test.step('elegir y cerrar no envía nada', async () => {
    await ana.prepararRefuerzo(uno!, primeras);
    await ana.cerrarRueda();
    expect(enviadas(ana)).toEqual([]);
  });

  const antes = ana.vista;
  const ordenes: Accion[] = [
    { tipo: 'reforzar', territorio: uno!, tropas: primeras },
    { tipo: 'reforzar', territorio: otro!, tropas: 1 },
  ];
  for (const orden of ordenes) await ana.ordenar(orden);
  await ana.foto('tras-reforzar');
  expect(enviadas(ana)).toEqual(ordenes);
  const debida = segunElMotor(antes, ordenes);
  expect(ana.vista.jugadores).toEqual(debida.jugadores);
  expect(ana.vista.territorios).toEqual(debida.territorios);
  if (total > primeras + 1) {
    await ana.cerrarRueda();
    await quedan(total - primeras - 1);
  }
  comprobarLimpieza([ana]);
});

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`si faltan tropas, un solo botón refuerza y conquista, en ${aparato}`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 1);
    await ana.esperarTurno();
    // Según el puesto, en el primer turno puede bastar siempre con las que ya hay.
    const buscar = () => conquistasPosibles(ana.vista).find((o) => o.coste > o.libres);
    let opcion = buscar();
    for (let turno = 0; turno < 4 && !opcion; turno++) {
      await ana.terminarTurno();
      await ana.esperarTurno();
      opcion = buscar();
    }
    const antes = enviadas(ana).length;
    expect(opcion, 'algo se conquista solo reforzando antes').toBeDefined();
    const { origen, destino, coste, libres } = opcion!;
    const habia = tropasNuevas(ana.vista);
    await ana.prepararConquista({ origen, destino, tropas: coste });
    await ana.foto(`reforzar-y-conquistar-${ana.movil ? 'movil' : 'escritorio'}`);
    await ana.cerrarRueda();
    await ana.atacar({ origen, destino, tropas: coste });
    expect(enviadas(ana).slice(antes)).toEqual([
      { tipo: 'reforzar', territorio: origen, tropas: coste - libres },
      { tipo: 'atacar', origen, destino, tropas: coste },
    ]);
    expect(ana.vista.territorios[destino].dueno).toBe(ana.jugadorId);
    expect(tropasNuevas(ana.vista)).toBe(habia - (coste - libres));
    comprobarLimpieza([ana]);
  });
}

test('las tropas nuevas que no se usan van solas a la frontera al terminar', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const quedan = tropasNuevas(ana.vista);
  await ana.pulsarOrden('Terminar turno');
  ana.anotarCambio();
  await expect(ana.barra).toContainText(/Si terminas ahora, irán? solas? a tu frontera\./);
  await ana.foto('terminar-con-tropas-sin-reforzar');
  await ana.pulsarOrden('Seguir jugando');
  ana.anotarCambio();
  const desde = ana.mensajes.length;
  await ana.terminarTurno();
  const solas = ana
    .eventos(desde)
    .flatMap((e) =>
      e.tipo === 'refuerzo' && e.automatica && e.jugadorId === ana.jugadorId ? [e.tropas] : [],
    );
  expect(solas.reduce((a, b) => a + b, 0)).toBe(quedan);
  comprobarLimpieza([ana]);
});

import { motor } from '@fronteras/engine';
import {
  BALANCE,
  TERRITORIO_IDS,
  type Accion,
  type EstadoPartida,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { porReclutar } from '../ayudas/pronostico';
import { test } from '../ayudas/prueba';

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

test('se recluta en varios territorios y el oro baja lo justo', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await empezarPartida([ana], 3);
  await ana.esperarTurno();
  const { capital, oro } = ana.jugador(ana.jugadorId!);
  const otro = misTerritorios(ana).find((id) => id !== capital)!;
  const queda = (n: number) =>
    expect(ana.barra).toContainText(`Tienes ${n} de oro: puedes reclutar ${porReclutar(ana.vista)} tropa`);
  await queda(oro);

  await test.step('elegir y cerrar no gasta nada', async () => {
    await ana.elegir(capital!);
    await ana.poner(3);
    await ana.cerrarTarjeta();
    expect(ana.enviados.flatMap((m) => m.accion ?? [])).toEqual([]);
  });

  const antes = ana.vista;
  const ordenes = [
    { tipo: 'reclutar', territorio: capital!, tropas: 4 },
    { tipo: 'reclutar', territorio: otro, tropas: 1 },
  ] as const;
  for (const orden of ordenes) await ana.ordenar(orden);
  await ana.foto('tras-reclutar');
  expect(ana.enviados.flatMap((m) => m.accion ?? [])).toEqual(ordenes);
  const debida = segunElMotor(antes, ordenes);
  expect(ana.vista.jugadores).toEqual(debida.jugadores);
  expect(ana.vista.territorios).toEqual(debida.territorios);
  await queda(oro - 5 * BALANCE.reclutar.oroPorTropa);
  comprobarLimpieza([ana]);
});

for (const [aparato, opciones] of [
  ['escritorio', ESCRITORIO],
  ['móvil', MOVIL],
] as const) {
  test(`si faltan tropas, un solo botón las recluta y conquista, en ${aparato}`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const ana = await Persona.nueva(browser, 'Ana', opciones);
    await empezarPartida([ana], 1);
    // El primer turno puede ser el de quien empieza, que aún no ataca.
    let destino: TerritorioId | undefined;
    for (let turno = 0; turno < 4 && !destino; turno++) {
      await ana.esperarTurno();
      for (const id of await ana.activos()) {
        await ana.elegir(id);
        if (await ana.boton(/^Reclutar \d+ y atacar/).isVisible()) {
          destino = id;
          break;
        }
        await ana.cerrarTarjeta();
      }
      if (!destino) await ana.terminarTurno();
    }
    expect(destino, 'se ha visto un ataque que pide reclutar').toBeDefined();
    await ana.foto(`reclutar-y-atacar-${ana.movil ? 'movil' : 'escritorio'}`);
    const desde = ana.mensajes.length;
    const enviados = ana.enviados.length;
    await ana.pulsarOrden(/^Reclutar \d+ y atacar/);
    await ana.esperarAplicadas(desde, 2);
    expect(ana.enviados.slice(enviados).map((m) => m.accion?.tipo)).toEqual(['reclutar', 'atacar']);
    expect(ana.vista.territorios[destino!].dueno).toBe(ana.jugadorId);
    await ana.comprobarResultado(ana.ultimoCombate(desde));
    comprobarLimpieza([ana]);
  });
}

test('fortificar gasta su oro y cuenta en lo que queda', async ({ browser }) => {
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
  await expect(ana.tarjeta.getByRole('spinbutton')).toHaveValue(String(maximo));
  await ana.reclutar(capital!, maximo);
  comprobarLimpieza([ana]);
});

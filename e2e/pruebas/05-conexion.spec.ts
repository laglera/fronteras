import { motor } from '@fronteras/engine';
import { expect, test } from '@playwright/test';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { Persona } from '../ayudas/persona';

test('recargar en pleno turno no hace perder el sitio', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await empezarPartida([ana, leo]);
  await ana.esperarTurno([leo]);
  await ana.ordenar(motor.elegirAccionBot(ana.vista));

  const antes = { yo: ana.jugadorId, vista: ana.vista, fin: ana.vistaActual!.finTurnoMs };
  const desde = ana.mensajes.length;
  await ana.page.reload();
  await ana.esperarMensaje('vista', desde);
  await ana.barra.waitFor();
  expect(ana.jugadorId).toBe(antes.yo);
  expect(ana.vista).toEqual(antes.vista);
  expect(ana.vistaActual!.finTurnoMs).toBe(antes.fin);
  await expect(ana.page.getByText('Tu turno', { exact: true })).toBeVisible();
  await jugarTurno(ana, 2);
  await leo.esperar('su turno', () => leo.leToca);
  expect(ana.sala!.participantes).toHaveLength(2);
  comprobarLimpieza([ana, leo]);
});

test('perder la conexión en pleno turno no hace perder el sitio', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await empezarPartida([ana, leo]);
  await ana.esperarTurno([leo]);
  const yo = ana.jugadorId;
  const turno = ana.vista.turno.numero;
  const aviso = ana.page.getByText('Sin conexión. Volviendo a entrar…');

  await ana.page.context().setOffline(true);
  await expect(aviso).toBeVisible({ timeout: 2_000 });
  await ana.foto('sin-conexion');
  await expect(ana.barra.getByRole('button', { name: 'Terminar turno' })).toBeDisabled();

  const desde = ana.mensajes.length;
  await ana.page.context().setOffline(false);
  await ana.esperarMensaje('vista', desde, undefined, 20_000);
  await expect(aviso).toHaveCount(0);
  expect(ana.jugadorId).toBe(yo);
  expect(ana.vista.turno.numero).toBe(turno);
  await ana.ordenar(motor.elegirAccionBot(ana.vista));
  await ana.terminarTurno();
  await leo.esperar('su turno', () => leo.leToca);
  expect(leo.sala!.participantes.every((p) => p.conectado)).toBe(true);
  console.log(`  consola durante el corte: ${ana.fallos.join(' | ') || 'nada'}`);
  expect(ana.fallos.filter((f) => !/ERR_INTERNET_DISCONNECTED|WebSocket/.test(f))).toEqual([]);
  comprobarLimpieza([leo]);
});

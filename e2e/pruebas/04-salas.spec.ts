import { expect } from '@playwright/test';
import { comprobarPrivacidad } from '../ayudas/buzon';
import { Conexion } from '../ayudas/conexion';
import { comprobarLimpieza, empezarPartida, jugarTurno } from '../ayudas/partida';
import { alguienPuedeSeguir, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

test('se entra en una partida privada con el enlace y sin registro', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  const codigo = await ana.crearPartida();
  const enlace = await ana.page.getByLabel('Enlace para invitar').inputValue();
  expect(new URL(enlace).pathname).toBe(`/p/${codigo}`);
  expect(enlace).toBe(ana.page.url());

  await leo.page.goto(enlace);
  // Lo único que se pide es el apodo.
  await expect(leo.page.getByRole('textbox')).toHaveCount(1);
  await leo.page.getByLabel('Tu apodo').fill('Leo');
  await leo.pulsar(leo.page.getByRole('button', { name: 'Entrar', exact: true }));
  await expect(leo.page.getByText('Ana empezará la partida cuando estéis todos.')).toBeVisible();
  await expect(ana.page.getByRole('heading', { name: '2 participantes de 4' })).toBeVisible();
  for (const p of [ana, leo]) {
    for (const token of [...ana.tokens, ...leo.tokens]) {
      expect(p.page.url()).not.toContain(token);
    }
  }
  comprobarLimpieza([ana, leo]);
});

test('una quinta persona no puede entrar', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  const intruso = await Persona.nueva(browser, 'Quinto');
  const codigo = await ana.crearPartida();
  const otros = [];
  for (const nombre of ['Leo', 'Eva', 'Iván']) otros.push(await Conexion.entrar(nombre, codigo));
  await expect(ana.page.getByRole('heading', { name: '4 participantes de 4' })).toBeVisible();

  await intruso.entrarPorEnlace(codigo);
  await expect(intruso.page.getByRole('alert')).toHaveText('La sala está llena.');
  await intruso.foto('quinta-persona');
  await expect(ana.page.getByRole('heading', { name: '4 participantes de 4' })).toBeVisible();

  await ana.page.getByRole('button', { name: 'Empezar la partida' }).click();
  await ana.barra.waitFor();
  await intruso.page.getByRole('button', { name: 'Volver a intentarlo' }).click();
  await expect(intruso.page.getByRole('alert')).toHaveText('La partida ya ha empezado.');
  expect(ana.vista.jugadores.map((j) => j.apodo).sort()).toEqual(['Ana', 'Eva', 'Iván', 'Leo']);
  comprobarPrivacidad([ana, intruso, ...otros]);
  for (const o of otros) o.cerrar();
});

async function buscarAleatoria(p: Persona): Promise<void> {
  await p.page.goto('/');
  await p.page.getByLabel('Tu apodo').fill(p.nombre);
  await p.pulsar(p.page.getByRole('button', { name: 'Partida aleatoria' }));
}

test('una sola persona acaba en una partida aleatoria con tres bots', async ({ browser }) => {
  const ana = await Persona.nueva(browser, 'Ana');
  await buscarAleatoria(ana);
  await expect(ana.page.getByRole('timer')).toBeVisible();
  const inicio = Date.now();
  await expect(ana.page.getByText('1 persona reunida de 4')).toBeVisible();
  await ana.page.waitForURL(/\/p\//, { timeout: 40_000 });
  await ana.barra.waitFor();
  const espera = (Date.now() - inicio) / 1000;
  expect(espera).toBeGreaterThan(25);
  expect(espera).toBeLessThan(35);
  expect(ana.vista.jugadores.filter((j) => j.esBot)).toHaveLength(3);
  await expect(
    ana.page.getByRole('list', { name: 'Jugadores' }).getByText('Bot', { exact: true }),
  ).toHaveCount(3);
  await ana.esperar('su turno', () => ana.leToca, 90_000);
  await jugarTurno(ana, 4);
  comprobarLimpieza([ana]);
});

test('cuatro personas que buscan partida empiezan al momento', async ({ browser }) => {
  const personas = [];
  for (const nombre of ['Ana', 'Leo', 'Eva', 'Iván']) {
    personas.push(await Persona.nueva(browser, nombre));
  }
  const inicio = Date.now();
  for (const p of personas) await buscarAleatoria(p);
  for (const p of personas) await p.barra.waitFor({ timeout: 15_000 });
  expect(Date.now() - inicio).toBeLessThan(20_000);
  expect(new Set(personas.map((p) => p.page.url())).size).toBe(1);
  expect(personas[0]!.vista.jugadores.map((j) => j.apodo).sort()).toEqual([
    'Ana',
    'Eva',
    'Iván',
    'Leo',
  ]);
  comprobarLimpieza(personas);
});

test('un pacto se puede rechazar y también cancelar con aviso', async ({ browser }) => {
  test.setTimeout(300_000);
  const ana = await Persona.nueva(browser, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo');
  await empezarPartida([ana, leo], 1);
  const nuestros = (p: Persona) =>
    p.vista.pactos.filter(
      (x) => x.jugadores.includes(ana.jugadorId!) && x.jugadores.includes(leo.jugadorId!),
    );

  await test.step('rechazar', async () => {
    const desde = ana.mensajes.length;
    await ana.proponer('Leo', 'alianza');
    await leo.responder('Ana', 'Rechazar');
    await ana.esperar('el rechazo', () =>
      ana.eventos(desde).some((e) => e.tipo === 'pactoRechazado'),
    );
    await expect(ana.rival('Leo').getByRole('button', { name: 'Proponer alianza' })).toBeVisible();
    for (const p of [ana, leo]) expect(nuestros(p)).toEqual([]);
    await ana.cerrarPanel('Pactos');
    await ana.page.getByRole('button', { name: /^Crónica/ }).click();
    await expect(ana.panel('Crónica')).toContainText('Leo ha rechazado tu propuesta.');
    await ana.cerrarPanel('Crónica');
  });

  let ultima = 0;
  await test.step('cancelar con aviso no tiene castigo', async () => {
    await ana.proponer('Leo', 'alianza');
    await leo.responder('Ana', 'Aceptar');
    await ana.esperar('el pacto', () => nuestros(ana).length === 1);
    const lealtades = (p: Persona) =>
      Object.values(p.vista.territorios).map((t) => [t.id, t.lealtad]);
    const { ronda } = ana.vista;
    const antes = lealtades(ana);
    const turno = ana.vista.turno.numero;
    await ana.rival('Leo').getByRole('button', { name: 'Cancelar con aviso' }).click();
    await expect(ana.rival('Leo')).toContainText('Lo has cancelado tú.');
    if (ana.vista.turno.numero === turno) expect(lealtades(ana)).toEqual(antes);
    ultima = nuestros(ana)[0]!.hastaRonda;
    expect(ultima).toBe(ronda + 1);
    expect(ana.jugador(ana.jugadorId!).sinPactosHastaRonda).toBeNull();
    await ana.foto('pacto-cancelado');
    await leo.abrirPactos();
    await expect(leo.rival('Ana')).toContainText(
      `El pacto ya está cancelado: termina al acabar la ronda ${ultima}.`,
    );
    await ana.cerrarPanel('Pactos');
    await leo.cerrarPanel('Pactos');
  });

  await test.step('el pacto cancelado termina al acabar la ronda anunciada', async () => {
    while (Math.max(ana.vista.ronda, leo.vista.ronda) <= ultima) {
      for (const p of [ana, leo]) {
        if (p.vista.ronda <= ultima) expect(nuestros(p)).toHaveLength(1);
      }
      const p = [ana, leo].find((x) => x.leToca);
      if (p) await p.terminarTurno();
      else await alguienPuedeSeguir([ana, leo]);
    }
    for (const p of [ana, leo]) {
      await p.esperar('la ronda siguiente', () => p.vista.ronda > ultima);
      expect(nuestros(p)).toEqual([]);
    }
  });
  comprobarLimpieza([ana, leo]);
});

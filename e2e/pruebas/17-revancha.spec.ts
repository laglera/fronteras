import { TERRITORIO_IDS, type VistaPartida } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { conSonido, sonidosDe } from '../ayudas/oido';
import { acabarPronto, comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, MOVIL, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const COLORES = ['rojo', 'azul', 'verde', 'amarillo'];
const revancha = (p: Persona) => p.page.getByRole('button', { name: 'Revancha', exact: true });
const situacion = (p: Persona, texto: string) =>
  expect(p.page.getByText(texto, { exact: true })).toBeVisible();
/** Qué territorios van juntos, sin importar de quién son. */
const zonas = (v: VistaPartida) =>
  v.jugadores
    .map((j) => TERRITORIO_IDS.filter((t) => v.territorios[t].dueno === j.id).join())
    .sort();

/** La partida número `n` de la sala está en pantalla, recién empezada. */
async function comienza(personas: readonly Persona[], n: number): Promise<void> {
  for (const p of personas) {
    await p.esperar(`la partida ${n}`, () => p.partida === n);
    await expect(p.barra).toBeVisible();
  }
}

test('dos personas juegan varias seguidas en la misma sala', async ({ browser }) => {
  test.setTimeout(180_000);
  const contexto = await browser.newContext(ESCRITORIO);
  await conSonido(contexto);
  const ana = await Persona.enContexto(contexto, 'Ana');
  const leo = await Persona.nueva(browser, 'Leo', MOVIL);
  const codigo = await empezarPartida([ana, leo]);
  const musicas = async () =>
    (await sonidosDe(ana.page)).filter((s) => s.nombre === 'musica-base').length;
  await expect.poll(musicas).toBe(2);
  const primera = ana.vista;
  const color = (p: Persona) => p.jugador(p.jugadorId!).color;
  const colores = [color(ana), color(leo)];
  await acabarPronto([ana, leo]);

  await test.step('se ve quién ha aceptado, también tras recargar', async () => {
    await situacion(ana, 'Fin de la partida');
    await ana.foto('revancha-final');
    await revancha(ana).dblclick();
    await situacion(leo, '1 de 2 quiere revancha.');
    await expect(leo.page.getByRole('row', { name: /^Ana/ })).toContainText('Quiere revancha');
    await leo.foto('revancha-pedida-movil');

    await ana.page.reload();
    await expect(ana.page.getByRole('button', { name: 'Esperando a los demás' })).toBeDisabled();
    await leo.page.reload();
    await situacion(leo, '1 de 2 quiere revancha.');
    // Recargar borra el permiso para sonar: hace falta un toque.
    await ana.page.getByRole('heading', { level: 1 }).click();
  });

  await test.step('empieza al aceptar la última, con otro reparto y el mismo color', async () => {
    await leo.pulsar(revancha(leo));
    await comienza([ana, leo], 2);
    await situacion(ana, `Juegas con el ${COLORES[colores[0]!]}. Esta es tu zona.`);
    await ana.foto('revancha-comienzo');
    expect(ana.page.url()).toContain(codigo);
    expect([color(ana), color(leo)]).toEqual(colores);
    expect(zonas(ana.vista)).not.toEqual(zonas(primera));
    expect(ana.vista).toMatchObject({ ronda: 1, pactos: [], resultado: null });
    await expect.poll(musicas).toBe(2);
    await ana.pulsar(ana.page.getByRole('button', { name: /^Crónica/ }));
    await expect(ana.panel('Crónica')).toContainText('Empieza la partida');
    await expect(ana.panel('Crónica')).not.toContainText('Fin de la partida');
    await ana.cerrarPanel('Crónica');
  });

  await test.step('la segunda revancha, mirando el mapa y con dos pestañas', async () => {
    await acabarPronto([ana, leo]);
    const otra = await Persona.enContexto(contexto, 'Ana');
    await otra.page.goto(`/p/${codigo}`);
    await leo.pulsar(leo.page.getByRole('button', { name: 'Mirar el mapa' }));
    await leo.foto('revancha-mapa-movil');
    await leo.pulsar(revancha(leo));
    await otra.pulsar(revancha(otra));
    await comienza([ana, otra, leo], 3);
    expect([color(ana), color(leo)]).toEqual(colores);
    await otra.page.close();
  });

  await test.step('si alguien se va, un bot ocupa su puesto y no hay que esperar', async () => {
    await acabarPronto([ana, leo]);
    await ana.pulsar(revancha(ana));
    await leo.pulsar(leo.page.getByRole('button', { name: 'Volver al inicio' }));
    const inicio = Date.now();
    await comienza([ana], 4);
    expect(Date.now() - inicio).toBeLessThan(3_000);
    expect(ana.vista.jugadores.map((j) => j.esBot).sort()).toEqual([false, true]);
    expect(color(ana)).toBe(colores[0]);

    await leo.page.goto(`/p/${codigo}`);
    await expect(leo.page.getByRole('alert')).toHaveText('La partida ya ha empezado.');
  });
  expect(leo.errores().map((e) => e.codigo)).toEqual(['partidaEmpezada']);
  expect(leo.fallos).toEqual([]);
  comprobarLimpieza([ana]);
});

test('en una partida aleatoria, a los 30 segundos empieza con quien haya aceptado', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const personas: Persona[] = [];
  for (const nombre of ['Ana', 'Leo', 'Eva', 'Iván']) {
    personas.push(await Persona.nueva(browser, nombre));
  }
  const [ana, leo, eva, ivan] = personas as [Persona, Persona, Persona, Persona];
  for (const p of personas) await p.buscarAleatoria();
  await comienza(personas, 1);
  await acabarPronto(personas);

  // Iván cierra la pestaña sin decir nada. Eva se queda mirando.
  await ivan.page.close();
  await ana.pulsar(revancha(ana));
  const inicio = Date.now();
  await situacion(ana, '1 de 3 quiere revancha.');
  await leo.pulsar(revancha(leo));
  await situacion(eva, '2 de 3 quieren revancha.');
  await ana.esperar('la revancha', () => ana.partida === 2, 40_000);
  const espera = (Date.now() - inicio) / 1000;
  expect(espera).toBeGreaterThan(28);
  expect(espera).toBeLessThan(33);
  await comienza([ana, leo], 2);
  expect(ana.vista.jugadores.filter((j) => j.esBot)).toHaveLength(2);

  await situacion(eva, 'La revancha ha empezado sin ti.');
  await eva.foto('revancha-sin-mi');
  await expect(revancha(eva)).toHaveCount(0);
  await eva.page.reload();
  await expect(eva.page.getByRole('alert')).toHaveText('La partida ya ha empezado.');
  expect(eva.fallos).toEqual([]);
  comprobarLimpieza([ana, leo]);
});

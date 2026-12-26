import { expect } from '@playwright/test';
import { misTerritorios } from '../ayudas/conquistas';
import { conSonido, NOMBRES, sonidosDe } from '../ayudas/oido';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const VUELTA_S = (48 * 4 * 60) / 74;

test('la música y los efectos suenan cuando toca, y se recuerda lo elegido', async ({
  browser,
}) => {
  const contexto = await browser.newContext(ESCRITORIO);
  await conSonido(contexto);
  const ana = await Persona.enContexto(contexto, 'Ana');
  const { page } = ana;
  let pedidos: string[] = [];
  page.on('request', (r) => {
    const { pathname, search } = new URL(r.url());
    // El servidor de desarrollo pide también el nombre de cada archivo.
    if (pathname.endsWith('.mp3') && !search.includes('import')) {
      pedidos.push(pathname.split('/').at(-1)!.replace('.mp3', ''));
    }
  });
  const sonidos = () => sonidosDe(page);
  const de = async (nombre: string) => (await sonidos()).filter((s) => s.nombre === nombre);
  const boton = (nombre: string) => page.getByRole('button', { name: nombre, exact: true });
  const interruptor = (nombre: string) => ana.panel('Sonido').getByRole('switch', { name: nombre });

  await test.step('en la portada y en la sala no suena ni se descarga nada', async () => {
    await empezarPartida([ana], 1, async () => {
      expect(pedidos).toEqual([]);
      expect(await sonidos()).toEqual([]);
    });
  });

  await test.step('en la partida, primero los efectos y luego la música', async () => {
    await expect.poll(() => de('musica-tension').then((s) => s.length)).toBe(2);
    expect(new Set(pedidos)).toEqual(new Set(NOMBRES.values()));
    expect(pedidos.slice(-2).sort()).toEqual(['musica-base', 'musica-tension']);
  });

  await test.step('las dos capas van juntas y las vueltas encajan', async () => {
    const base = await de('musica-base');
    const tension = await de('musica-tension');
    const horas = base.map((s) => s.hora);
    expect(tension.map((s) => s.hora)).toEqual(horas);
    expect(horas[1]! - horas[0]!).toBeCloseTo(VUELTA_S, 6);
    // La cola de una vuelta sigue sonando cuando empieza la otra.
    for (const s of [...base, ...tension]) {
      expect(s.desde).toBe(0);
      expect(s.dura).toBeGreaterThan(VUELTA_S + 1);
    }
  });

  await test.step('avisa de mi turno y de lo que hago', async () => {
    await ana.esperarTurno();
    await expect.poll(() => de('tu-turno').then((s) => s.length)).toBe(1);
    await ana.elegir(misTerritorios(ana.vista)[0]!);
    await expect.poll(() => de('tocar').then((s) => s.length)).toBe(1);
    await ana.cerrarRueda();
  });

  await test.step('sin efectos, tocar el mapa no suena', async () => {
    await boton('Sonido').click();
    await interruptor('Efectos').uncheck();
    await ana.foto('sonido-panel');
    await page.keyboard.press('Escape');
    const antes = (await sonidos()).length;
    await ana.elegir(misTerritorios(ana.vista)[0]!);
    await page.waitForTimeout(500);
    expect(await sonidos()).toHaveLength(antes);
    await ana.cerrarRueda();
  });

  await test.step('con todo apagado, tras recargar no se activa el audio ni se descarga', async () => {
    await boton('Sonido').click();
    await interruptor('Música').uncheck();
    pedidos = [];
    await page.reload();
    await ana.barra.waitFor();
    await boton('Sonido, apagado').click();
    await expect(interruptor('Música')).not.toBeChecked();
    await expect(interruptor('Efectos')).not.toBeChecked();
    // Más de lo que espera la música para empezar.
    await page.waitForTimeout(2_500);
    expect(pedidos).toEqual([]);
    expect(await page.evaluate(() => window.oido)).toEqual({ contextos: 0, sonidos: [] });
  });

  await test.step('al volver a encenderlo suena sin recargar, y nada de lo anterior', async () => {
    await interruptor('Música').check();
    await expect.poll(() => de('musica-base').then((s) => s.length)).toBe(2);
    await interruptor('Efectos').check();
    expect((await sonidos()).every((s) => s.nombre.startsWith('musica'))).toBe(true);
  });

  await test.step('la prueba no se oye: todo va a una salida a volumen cero', async () => {
    const volumen = () => (new AudioContext().destination as unknown as GainNode).gain.value;
    expect(await page.evaluate(volumen)).toBe(0);
  });

  await test.step('los créditos están a mano', async () => {
    await ana.panel('Sonido').getByRole('button', { name: 'Créditos' }).click();
    await expect(ana.panel('Créditos')).toContainText('Alexander Holm');
    await ana.foto('sonido-creditos');
  });

  comprobarLimpieza([ana]);
});

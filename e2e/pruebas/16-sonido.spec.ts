import { expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { misTerritorios } from '../ayudas/conquistas';
import { comprobarLimpieza, empezarPartida } from '../ayudas/partida';
import { ESCRITORIO, Persona } from '../ayudas/persona';
import { test } from '../ayudas/prueba';

const VUELTA_S = (48 * 4 * 60) / 74;

const carpeta = fileURLToPath(new URL('../../apps/web/src/sonido/archivos', import.meta.url));
/** Cada archivo se reconoce por la suma de sus bytes: hay varios que pesan lo mismo. */
const NOMBRES = new Map(
  readdirSync(carpeta).map((a) => [
    readFileSync(`${carpeta}/${a}`).reduce((suma, byte) => suma + byte, 0),
    a.replace('.mp3', ''),
  ]),
);

interface Oido {
  contextos: number;
  sonidos: { suma: number; dura: number; hora: number; desde: number }[];
}
declare global {
  interface Window {
    oido: Oido;
  }
}

/** Apunta lo que la página hace sonar, sin cambiarlo. */
function espiar(): void {
  const oido: Oido = { contextos: 0, sonidos: [] };
  window.oido = oido;
  const sumas = new WeakMap<AudioBuffer, number>();
  window.AudioContext = class extends AudioContext {
    constructor() {
      super();
      oido.contextos++;
    }
    override async decodeAudioData(datos: ArrayBuffer): Promise<AudioBuffer> {
      const suma = new Uint8Array(datos).reduce((total, byte) => total + byte, 0);
      const sonido = await super.decodeAudioData(datos);
      sumas.set(sonido, suma);
      return sonido;
    }
  };
  const empezar = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (hora = 0, desde = 0) {
    const { buffer } = this;
    if (buffer) {
      oido.sonidos.push({ suma: sumas.get(buffer)!, dura: buffer.duration, hora, desde });
    }
    empezar.call(this, hora, desde);
  };
}

test('la música y los efectos suenan cuando toca, y se recuerda lo elegido', async ({
  browser,
}) => {
  const contexto = await browser.newContext(ESCRITORIO);
  await contexto.addInitScript(espiar);
  await contexto.addInitScript(() => {
    try {
      const volumenes = { musica: 0.22, efectos: 0.5 };
      localStorage['fronteras:sonido'] ??= JSON.stringify({
        musica: { encendido: true, volumen: volumenes.musica },
        efectos: { encendido: true, volumen: volumenes.efectos },
      });
    } catch {
      // Las páginas en blanco no tienen almacenamiento.
    }
  });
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
  const sonidos = async () => {
    const { sonidos } = await page.evaluate(() => window.oido);
    return sonidos.map((s) => ({ ...s, nombre: NOMBRES.get(s.suma)! }));
  };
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

  await test.step('los créditos están a mano', async () => {
    await ana.panel('Sonido').getByRole('button', { name: 'Créditos' }).click();
    await expect(ana.panel('Créditos')).toContainText('Alexander Holm');
    await ana.foto('sonido-creditos');
  });

  comprobarLimpieza([ana]);
});

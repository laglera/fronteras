import type { BrowserContext, Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const carpeta = fileURLToPath(new URL('../../apps/web/src/sonido/archivos', import.meta.url));
/** Cada archivo se reconoce por la suma de sus bytes: hay varios que pesan lo mismo. */
export const NOMBRES = new Map(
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

/**
 * Pone una salida a volumen cero entre la página y los altavoces. El motor de audio trabaja igual, así
 * que se puede mirar lo que hace. WebKit no tiene ninguna opción para quitar el sonido.
 */
export function silenciar(): void {
  const salidas = new WeakMap<BaseAudioContext, GainNode>();
  const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'destination')!.get!;
  Object.defineProperty(BaseAudioContext.prototype, 'destination', {
    configurable: true,
    get(this: BaseAudioContext) {
      let salida = salidas.get(this);
      if (!salida) {
        salida = this.createGain();
        salida.gain.value = 0;
        salida.connect(real.call(this) as AudioNode);
        salidas.set(this, salida);
      }
      return salida;
    },
  });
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

/** Enciende la música y los efectos, que las demás pruebas quitan, y apunta lo que suena. */
export async function conSonido(contexto: BrowserContext): Promise<void> {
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
}

/** Lo que ha sonado hasta ahora en una página, con el nombre de cada archivo. */
export async function sonidosDe(page: Page) {
  const { sonidos } = await page.evaluate(() => window.oido);
  return sonidos.map((s) => ({ ...s, nombre: NOMBRES.get(s.suma)! }));
}

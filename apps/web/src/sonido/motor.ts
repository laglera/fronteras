import { CAPAS, EFECTOS, importancia, urlDe, VUELTA_S, type Capa, type Efecto } from './catalogo';
import { alCambiarPreferencias, preferencias, seOye, type Preferencias } from './preferencias';

/*
 * Música y efectos con Web Audio. Nada de esto puede estropear la partida: si el navegador no deja
 * sonar, o no llega un archivo, no se oye y ya está.
 */

/** Cuánto tardan los cambios de volumen de la música, en segundos. */
const ENTRADA_S = 3;
const SALIDA_S = 2;
const TENSION_S = 4;
const AL_OCULTAR_S = 0.3;
const AL_VOLVER_S = 1;
const AJUSTE_S = 0.1;

const VOCES_A_LA_VEZ = 3;
/** Un efecto que llega tarde, porque aún se estaba cargando, ya no viene a cuento. */
const TARDE_S = 0.4;
/** Margen para preparar las dos capas antes de que suenen. */
const PREPARAR_S = 0.1;

/** Una ganancia que va en línea recta de un volumen a otro, sin saltos aunque cambie a medias. */
class Volumen {
  readonly nodo: GainNode;
  readonly #ctx: BaseAudioContext;
  #tramo: { desde: number; hasta: number; inicio: number; fin: number };

  constructor(ctx: BaseAudioContext, inicial: number, salida: AudioNode) {
    this.#ctx = ctx;
    this.nodo = ctx.createGain();
    this.nodo.gain.value = inicial;
    this.nodo.connect(salida);
    this.#tramo = { desde: inicial, hasta: inicial, inicio: 0, fin: 0 };
  }

  ir(hasta: number, segundos: number): void {
    if (hasta === this.#tramo.hasta) return;
    const ahora = this.#ctx.currentTime;
    // Se calcula aquí porque no todos los navegadores dicen por dónde va un cambio a medias.
    const { desde, hasta: antes, inicio, fin } = this.#tramo;
    const parte = ahora >= fin ? 1 : (ahora - inicio) / (fin - inicio);
    const actual = desde + (antes - desde) * parte;
    const { gain } = this.nodo;
    gain.cancelScheduledValues(ahora);
    gain.setValueAtTime(actual, ahora);
    gain.linearRampToValueAtTime(hasta, ahora + segundos);
    this.#tramo = { desde: actual, hasta, inicio: ahora, fin: ahora + segundos };
  }
}

/** La música de una partida, desde que entra hasta que se apaga. */
interface Sesion {
  /** Cuándo empieza la primera vuelta, en el reloj del audio. */
  inicio: number;
  volumen: Volumen;
  tension: Volumen;
  fuentes: Set<AudioBufferSourceNode>;
}

interface Voz {
  efecto: Efecto;
  fuente: AudioBufferSourceNode;
}

export interface Entorno {
  crearContexto: () => AudioContext;
  traer: (url: string) => Promise<ArrayBuffer>;
}

const NAVEGADOR: Entorno = {
  crearContexto: () => new AudioContext(),
  traer: async (url) => {
    const respuesta = await fetch(url);
    if (!respuesta.ok) throw new Error(`No ha llegado ${url}`);
    return respuesta.arrayBuffer();
  },
};

export class MotorSonido {
  readonly #entorno: Entorno;
  #ctx: AudioContext | null = null;
  #efectos: Volumen | null = null;
  readonly #archivos = new Map<Efecto | Capa, Promise<ArrayBuffer>>();
  readonly #listos = new Map<Efecto | Capa, Promise<AudioBuffer>>();
  #voces: Voz[] = [];
  #sesion: Sesion | null = null;
  #enPartida = false;
  /** El juego ya se puede usar: la música puede ocupar la red. */
  #sinPrisa = false;
  #tensa = false;
  #oculta = false;

  constructor(entorno: Entorno = NAVEGADOR) {
    this.#entorno = entorno;
  }

  /** El audio solo se puede activar mientras se toca algo. Devuelve cómo dejar de escuchar. */
  escuchar(): () => void {
    const activar = () => this.#activar();
    // En algunos móviles no basta con apoyar el dedo: cuenta levantarlo.
    const toques = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
    for (const toque of toques) window.addEventListener(toque, activar, true);
    const dejar = alCambiarPreferencias(() => {
      // Quien enciende el sonido lo hace con un toque.
      this.#activar();
      const { efectos } = preferencias();
      this.#efectos?.ir(efectos.encendido ? efectos.volumen : 0, AJUSTE_S);
      this.#ajustar(AJUSTE_S);
    });
    return () => {
      for (const toque of toques) window.removeEventListener(toque, activar, true);
      dejar();
    };
  }

  #activar(): void {
    const { musica, efectos } = preferencias();
    if (!seOye(musica) && !seOye(efectos)) return;
    try {
      if (!this.#ctx) {
        this.#ctx = this.#entorno.crearContexto();
        this.#efectos = new Volumen(
          this.#ctx,
          efectos.encendido ? efectos.volumen : 0,
          this.#ctx.destination,
        );
        this.#ajustar();
      }
      if (this.#ctx.state !== 'running') this.#ctx.resume().catch(() => {});
    } catch {
      // Sin audio en este navegador, o bloqueado.
      this.#ctx = null;
    }
  }

  // ---------- Partida ----------

  entrar(): void {
    this.#enPartida = true;
    this.#ajustar();
  }

  salir(): void {
    this.#enPartida = false;
    this.#sinPrisa = false;
    this.#callar(SALIDA_S);
  }

  /** El juego ya está en pantalla y se puede usar. */
  permitirMusica(): void {
    this.#sinPrisa = true;
    this.#ajustar();
  }

  tension(hay: boolean): void {
    this.#tensa = hay;
    this.#sesion?.tension.ir(hay ? 1 : 0, TENSION_S);
  }

  ocultar(oculta: boolean): void {
    if (oculta === this.#oculta) return;
    this.#oculta = oculta;
    this.#ajustar(oculta ? AL_OCULTAR_S : AL_VOLVER_S);
  }

  /** Deja la música y las cargas como pide la situación actual. */
  #ajustar(segundos = AJUSTE_S): void {
    const { musica, efectos }: Preferencias = preferencias();
    if (this.#enPartida && seOye(efectos)) this.#cargarEfectos();
    if (!this.#enPartida) return;
    if (!musica.encendido) return this.#callar(AL_OCULTAR_S);
    if (this.#sesion) this.#sesion.volumen.ir(this.#oculta ? 0 : musica.volumen, segundos);
    else if (this.#sinPrisa && seOye(musica)) void this.#empezarMusica();
  }

  // ---------- Archivos ----------

  #traer(nombre: Efecto | Capa): Promise<ArrayBuffer> {
    let archivo = this.#archivos.get(nombre);
    if (!archivo) {
      archivo = this.#entorno.traer(urlDe(nombre));
      this.#archivos.set(nombre, archivo);
      // Si no ha llegado, se vuelve a pedir la próxima vez.
      archivo.catch(() => this.#archivos.delete(nombre));
    }
    return archivo;
  }

  #preparar(ctx: AudioContext, nombre: Efecto | Capa): Promise<AudioBuffer> {
    let listo = this.#listos.get(nombre);
    if (!listo) {
      listo = this.#traer(nombre).then((datos) => ctx.decodeAudioData(datos));
      this.#listos.set(nombre, listo);
      listo.then(
        // Ya no hacen falta los datos comprimidos.
        () => this.#archivos.delete(nombre),
        () => {
          this.#archivos.delete(nombre);
          this.#listos.delete(nombre);
        },
      );
    }
    return listo;
  }

  #cargarEfectos(): void {
    for (const efecto of EFECTOS) {
      if (this.#listos.has(efecto)) continue;
      const carga: Promise<unknown> = this.#ctx
        ? this.#preparar(this.#ctx, efecto)
        : this.#traer(efecto);
      carga.catch(() => {});
    }
  }

  // ---------- Música ----------

  async #empezarMusica(): Promise<void> {
    const ctx = this.#ctx;
    if (!ctx) return;
    let capas: readonly AudioBuffer[];
    try {
      capas = await Promise.all(CAPAS.map((capa) => this.#preparar(ctx, capa)));
    } catch {
      return;
    }
    // Mientras se cargaba puede haber empezado ya, haberse apagado o haber terminado la partida.
    if (this.#sesion || !this.#enPartida || !this.#sinPrisa) return;
    const { musica } = preferencias();
    if (!seOye(musica)) return;
    const volumen = new Volumen(ctx, 0, ctx.destination);
    const tension = new Volumen(ctx, this.#tensa ? 1 : 0, volumen.nodo);
    const sesion: Sesion = {
      inicio: ctx.currentTime + PREPARAR_S,
      volumen,
      tension,
      fuentes: new Set(),
    };
    this.#sesion = sesion;
    this.#programar(ctx, sesion, capas, 0);
    this.#programar(ctx, sesion, capas, 1);
    volumen.ir(this.#oculta ? 0 : musica.volumen, ENTRADA_S);
  }

  /**
   * Las dos capas de una vuelta, a la misma hora exacta. Siempre hay una vuelta entera programada por
   * delante: al acabar una se programa la que va dos después, con minutos de margen.
   */
  #programar(
    ctx: AudioContext,
    sesion: Sesion,
    capas: readonly AudioBuffer[],
    vuelta: number,
  ): void {
    const hora = sesion.inicio + vuelta * VUELTA_S;
    // Si aun así se llegara tarde, se entra por donde iría, sin perder el compás.
    const retraso = Math.max(0, ctx.currentTime - hora);
    CAPAS.forEach((capa, i) => {
      const fuente = ctx.createBufferSource();
      fuente.buffer = capas[i]!;
      fuente.connect(capa === 'musica-tension' ? sesion.tension.nodo : sesion.volumen.nodo);
      sesion.fuentes.add(fuente);
      fuente.onended = () => {
        sesion.fuentes.delete(fuente);
        fuente.disconnect();
        if (i === 0 && this.#sesion === sesion) this.#programar(ctx, sesion, capas, vuelta + 2);
      };
      fuente.start(hora + retraso, retraso);
    });
  }

  #callar(segundos: number): void {
    const sesion = this.#sesion;
    if (!sesion || !this.#ctx) return;
    this.#sesion = null;
    sesion.volumen.ir(0, segundos);
    for (const fuente of sesion.fuentes) fuente.stop(this.#ctx.currentTime + segundos);
  }

  // ---------- Efectos ----------

  efecto(efecto: Efecto): void {
    const ctx = this.#ctx;
    if (!ctx || !seOye(preferencias().efectos)) return;
    const pedido = ctx.currentTime;
    this.#preparar(ctx, efecto).then(
      (sonido) => {
        // Con el audio parado, el reloj no corre y todo sonaría de golpe al volver.
        if (ctx.state !== 'running') return;
        if (ctx.currentTime - pedido < TARDE_S) this.#lanzar(ctx, efecto, sonido);
      },
      () => {},
    );
  }

  #lanzar(ctx: AudioContext, efecto: Efecto, sonido: AudioBuffer): void {
    if (this.#voces.length >= VOCES_A_LA_VEZ) {
      const menor = this.#voces.reduce((a, b) =>
        importancia(b.efecto) < importancia(a.efecto) ? b : a,
      );
      if (importancia(menor.efecto) >= importancia(efecto)) return;
      this.#voces = this.#voces.filter((voz) => voz !== menor);
      menor.fuente.stop();
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = sonido;
    fuente.connect(this.#efectos!.nodo);
    const voz: Voz = { efecto, fuente };
    fuente.onended = () => {
      this.#voces = this.#voces.filter((otra) => otra !== voz);
      fuente.disconnect();
    };
    this.#voces.push(voz);
    fuente.start();
  }
}

export const sonido = new MotorSonido();

import { motor as reglas } from '@fronteras/engine';
import type { Evento, Pacto } from '@fronteras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESCENARIOS } from '../src/demo/escenarios';
import { EFECTOS, urlDe, VUELTA_S } from '../src/sonido/catalogo';
import { MotorSonido } from '../src/sonido/motor';
import { cambiarCanal, DE_SERIE, preferencias } from '../src/sonido/preferencias';
import { efectoDe, hayTension, queSuena } from '../src/sonido/sucesos';

const YO = 'j1';
const pacto = (a: string, b: string): Pacto => ({
  ...ESCENARIOS.pactos.partida.pactos[0]!,
  jugadores: [a, b],
});
const conquista = (jugadorId: string, defensor: string | null): Evento => ({
  tipo: 'conquista',
  jugadorId,
  defensor,
  origen: 'china',
  destino: 'india',
  enviadas: 5,
  bajas: 3,
});
const propuesta = (de: string, para: string): Evento => ({
  tipo: 'pactoPropuesto',
  propuesta: { ...ESCENARIOS.propuestas.partida.propuestas[0]!, de, para },
});
const turno = (jugadorId: string): Evento => ({
  tipo: 'turnoIniciado',
  jugadorId,
  ronda: 2,
  tropas: 3,
  porTerreno: 3,
  continentes: [],
});
const fin = (ganador: string | null): Evento => ({
  tipo: 'partidaTerminada',
  resultado: { ganador, motivo: 'rondas', clasificacion: [] },
});
const refuerzo = (jugadorId: string, automatica = false): Evento => ({
  tipo: 'refuerzo',
  jugadorId,
  territorio: 'china',
  tropas: 2,
  automatica,
});
const continente = (jugadorId: string): Evento => ({
  tipo: 'continenteCompleto',
  jugadorId,
  continente: 'europa',
});

describe('qué suena con cada suceso', () => {
  it.each<[string, Evento, ReturnType<typeof efectoDe>]>([
    ['empieza mi turno', turno(YO), 'tu-turno'],
    ['refuerzo', refuerzo(YO), 'reforzar'],
    [
      'muevo tropas',
      {
        tipo: 'movimiento',
        jugadorId: YO,
        origen: 'china',
        destino: 'india',
        tropas: 1,
      },
      'mover',
    ],
    ['conquisto', conquista(YO, 'j2'), 'conquistar'],
    ['me quitan un territorio', conquista('j2', YO), 'perder'],
    ['completo un continente', continente(YO), 'continente'],
    ['me proponen una alianza', propuesta('j2', YO), 'propuesta'],
    ['se firma una alianza mía', { tipo: 'pactoFirmado', pacto: pacto('j2', YO) }, 'alianza'],
    ['me traicionan', { tipo: 'pactoTraicionado', pacto: pacto(YO, 'j2'), por: 'j2' }, 'traicion'],
    ['traiciono', { tipo: 'pactoTraicionado', pacto: pacto(YO, 'j2'), por: YO }, 'traicion'],
    ['gano', fin(YO), 'victoria'],
    ['gana otro', fin('j2'), 'derrota'],
  ])('%s', (_, evento, efecto) => {
    expect(efectoDe(evento, YO)).toBe(efecto);
  });

  it.each<[string, Evento]>([
    ['empieza el turno de otro', turno('j2')],
    ['otro refuerza', refuerzo('j2')],
    ['mis tropas sin usar se reparten solas', refuerzo(YO, true)],
    ['otros se atacan entre ellos', conquista('j2', 'j3')],
    ['otro conquista un neutral', conquista('j2', null)],
    ['otro completa un continente', continente('j2')],
    ['propongo una alianza', propuesta(YO, 'j2')],
    ['se alían otros', { tipo: 'pactoFirmado', pacto: pacto('j2', 'j3') }],
    ['se traicionan otros', { tipo: 'pactoTraicionado', pacto: pacto('j2', 'j3'), por: 'j2' }],
  ])('no suena si %s', (_, evento) => {
    expect(efectoDe(evento, YO)).toBeNull();
  });

  it('de varias cosas juntas suena la que más importa', () => {
    const traicion: Evento = {
      tipo: 'pactoTraicionado',
      pacto: pacto(YO, 'j2'),
      por: 'j2',
    };
    const alianza: Evento = { tipo: 'pactoFirmado', pacto: pacto(YO, 'j3') };
    const deMenosAMas = [
      refuerzo(YO),
      conquista(YO, null),
      alianza,
      continente(YO),
      traicion,
      fin(YO),
    ];
    const esperado = ['reforzar', 'conquistar', 'alianza', 'continente', 'traicion', 'victoria'];
    deMenosAMas.forEach((_, i) => {
      const juntas = deMenosAMas.slice(0, i + 1);
      expect(queSuena(juntas, YO, false)).toBe(esperado[i]);
      expect(queSuena(juntas.reverse(), YO, false)).toBe(esperado[i]);
    });
    expect(queSuena([], YO, false)).toBeNull();
  });

  it('con la pestaña oculta solo avisa de mi turno', () => {
    expect(queSuena([conquista('j2', YO), turno(YO)], YO, true)).toBe('tu-turno');
    expect(queSuena([conquista('j2', YO)], YO, true)).toBeNull();
  });

  it('hay un archivo para cada efecto', () => {
    expect(new Set(EFECTOS.map(urlDe)).size).toBe(EFECTOS.length);
    expect(EFECTOS.every((e) => urlDe(e).includes(e))).toBe(true);
  });
});

describe('la tensión', () => {
  const partida = reglas.vistaPara(ESCENARIOS.cuatro.partida, YO);
  const con = (ronda: number, numTerritorios: number) => ({
    ...partida,
    ronda,
    jugadores: partida.jugadores.map((j, i) => (i === 2 ? { ...j, numTerritorios } : j)),
  });
  it('sube cuando faltan 2 rondas o a alguien le faltan 2 territorios', () => {
    expect(hayTension(con(7, 12))).toBe(false);
    expect(hayTension(con(8, 12))).toBe(true);
    expect(hayTension(con(7, 13))).toBe(true);
  });
});

describe('las preferencias', () => {
  it('de serie, todo encendido y la música baja', () => {
    expect(preferencias()).toEqual({
      musica: { encendido: true, volumen: 0.22 },
      efectos: { encendido: true, volumen: 0.5 },
    });
  });
  it('se recuerdan en el navegador', () => {
    cambiarCanal('musica', { encendido: false });
    cambiarCanal('efectos', { volumen: 0.8 });
    expect(JSON.parse(localStorage.getItem('fronteras:sonido')!)).toEqual({
      musica: { encendido: false, volumen: 0.22 },
      efectos: { encendido: true, volumen: 0.8 },
    });
    expect(preferencias().efectos.volumen).toBe(0.8);
  });
  it.each(['{', 'null', '3', '{"musica":{"volumen":7,"encendido":"sí"},"efectos":null}'])(
    'lo guardado que no vale se ignora: %s',
    (texto) => {
      localStorage.setItem('fronteras:sonido', texto);
      expect(preferencias()).toEqual(DE_SERIE);
    },
  );
  it('sin almacenamiento valen mientras dure la página', () => {
    const espias = (['getItem', 'setItem'] as const).map((m) =>
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new Error('bloqueado');
      }),
    );
    cambiarCanal('musica', { volumen: 0.1 });
    expect(preferencias().musica.volumen).toBe(0.1);
    cambiarCanal('musica', DE_SERIE.musica);
    for (const espia of espias) espia.mockRestore();
  });
});

/** Un contexto de audio de mentira: apunta lo que se le pide y el reloj lo mueve la prueba. */
class ContextoFalso {
  currentTime = 0;
  state: AudioContextState = 'running';
  destination = {};
  fuentes: FuenteFalsa[] = [];
  ganancias: GananciaFalsa[] = [];
  resume = vi.fn(() => Promise.resolve());
  createGain() {
    const g = new GananciaFalsa();
    this.ganancias.push(g);
    return g;
  }
  createBufferSource() {
    const f = new FuenteFalsa();
    this.fuentes.push(f);
    return f;
  }
  decodeAudioData = (datos: ArrayBuffer) =>
    Promise.resolve({ nombre: new TextDecoder().decode(datos) });
  /** Adelanta el reloj y acaba lo que tenga que acabar. */
  avanzar(segundos: number) {
    this.currentTime += segundos;
    for (const f of [...this.fuentes])
      if (!f.acabada && this.currentTime >= f.final) {
        f.acabada = true;
        f.onended?.();
      }
  }
  de(nombre: string) {
    return this.fuentes.filter((f) => f.buffer?.nombre.includes(`/${nombre}.mp3`));
  }
}
class GananciaFalsa {
  destino: unknown = null;
  rampas: [tipo: string, valor: number, hora: number][] = [];
  gain = {
    value: 1,
    cancelScheduledValues: () => {},
    setValueAtTime: (v: number, t: number) => void this.rampas.push(['pone', v, t]),
    linearRampToValueAtTime: (v: number, t: number) => void this.rampas.push(['llega', v, t]),
  };
  connect(destino: unknown) {
    this.destino = destino;
  }
}
const DURA = { musica: 161.7, efecto: 2 };
class FuenteFalsa {
  buffer: { nombre: string } | null = null;
  destino: unknown = null;
  inicio = NaN;
  desde = 0;
  final = Infinity;
  acabada = false;
  onended: (() => void) | null = null;
  connect(destino: unknown) {
    this.destino = destino;
  }
  disconnect() {}
  start(hora = 0, desde = 0) {
    this.inicio = hora;
    this.desde = desde;
    this.final =
      hora + (this.buffer!.nombre.includes('musica') ? DURA.musica : DURA.efecto) - desde;
  }
  stop = vi.fn((hora = 0) => void (this.final = Math.min(this.final, hora)));
}

describe('el motor de sonido', () => {
  let ctx: ContextoFalso;
  let motor: MotorSonido;
  let dejar: () => void;
  const crearContexto = vi.fn(() => ctx as unknown as AudioContext);
  const traer = vi.fn((url: string) =>
    Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer),
  );
  const asentar = () => new Promise((r) => setTimeout(r));
  const tocarPagina = () => window.dispatchEvent(new Event('pointerdown'));
  const pedidos = () => traer.mock.calls.map(([url]) => url);

  beforeEach(() => {
    vi.clearAllMocks();
    crearContexto.mockImplementation(() => ctx as unknown as AudioContext);
    traer.mockImplementation((url) =>
      Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer),
    );
    ctx = new ContextoFalso();
    motor = new MotorSonido({ crearContexto, traer });
    dejar = motor.escuchar();
  });
  afterEach(() => dejar());

  const conMusica = async () => {
    tocarPagina();
    motor.entrar();
    motor.permitirMusica();
    await asentar();
  };
  const volumenMusica = () => ctx.de('musica-base')[0]!.destino as GananciaFalsa;
  const volumenTension = () => ctx.de('musica-tension')[0]!.destino as GananciaFalsa;

  it('nada suena antes del primer toque', async () => {
    motor.entrar();
    motor.permitirMusica();
    motor.efecto('tu-turno');
    await asentar();
    expect(crearContexto).not.toHaveBeenCalled();
    tocarPagina();
    await asentar();
    expect(crearContexto).toHaveBeenCalledTimes(1);
    expect(ctx.de('musica-base')).toHaveLength(2);
    expect(ctx.de('tu-turno')).toHaveLength(0);
  });

  it('fuera de la partida no hay música ni se trae nada', async () => {
    tocarPagina();
    await asentar();
    expect(traer).not.toHaveBeenCalled();
    expect(ctx.fuentes).toHaveLength(0);
  });

  it('los efectos se traen al entrar y la música solo cuando el juego ya se puede usar', async () => {
    tocarPagina();
    motor.entrar();
    await asentar();
    expect(pedidos()).toHaveLength(EFECTOS.length);
    expect(pedidos().some((url) => url.includes('musica'))).toBe(false);
    motor.permitirMusica();
    await asentar();
    expect(pedidos().filter((url) => url.includes('musica'))).toHaveLength(2);
  });

  it('dos vueltas encajan sin hueco ni salto, y las dos capas van a la vez', async () => {
    await conMusica();
    for (let i = 0; i < 40; i++) ctx.avanzar(20);
    const base = ctx.de('musica-base');
    const tension = ctx.de('musica-tension');
    expect(base.length).toBeGreaterThan(5);
    expect(tension.map((f) => f.inicio)).toEqual(base.map((f) => f.inicio));
    expect(VUELTA_S).toBeCloseTo(155.6757, 4);
    base.forEach((f, i) => {
      expect(f.inicio).toBe(base[0]!.inicio + i * VUELTA_S);
      expect(f.desde).toBe(0);
      // La cola de cada vuelta suena sobre el principio de la siguiente.
      if (base[i + 1]) expect(f.inicio + DURA.musica).toBeGreaterThan(base[i + 1]!.inicio);
    });
    // Siempre queda más de una vuelta programada por delante.
    expect(base.at(-1)!.final - ctx.currentTime).toBeGreaterThan(VUELTA_S);
  });

  it('si la pestaña se duerme más de la cuenta, vuelve a entrar en su compás', async () => {
    await conMusica();
    ctx.avanzar(500);
    const base = ctx.de('musica-base');
    const tarde = base[2]!;
    expect(tarde.inicio - tarde.desde).toBeCloseTo(base[0]!.inicio + 2 * VUELTA_S, 9);
    expect(ctx.de('musica-tension')[2]).toMatchObject({
      inicio: tarde.inicio,
      desde: tarde.desde,
    });
  });

  it('la música entra en 3 s y al salir baja en 2', async () => {
    await conMusica();
    expect(volumenMusica().rampas).toEqual([
      ['pone', 0, 0],
      ['llega', 0.22, 3],
    ]);
    ctx.avanzar(10);
    motor.salir();
    expect(volumenMusica().rampas.slice(-2)).toEqual([
      ['pone', 0.22, 10],
      ['llega', 0, 12],
    ]);
    expect(ctx.fuentes.every((f) => f.final <= 12)).toBe(true);
    ctx.avanzar(200);
    expect(ctx.de('musica-base')).toHaveLength(2);
  });

  it('la tensión sube y baja en 4 s, sin salto aunque cambie a medias', async () => {
    await conMusica();
    expect(volumenTension().gain.value).toBe(0);
    ctx.avanzar(10);
    motor.tension(true);
    ctx.avanzar(1);
    motor.tension(false);
    expect(volumenTension().rampas).toEqual([
      ['pone', 0, 10],
      ['llega', 1, 14],
      ['pone', 0.25, 11],
      ['llega', 0, 15],
    ]);
  });

  it('con la pestaña oculta la música se calla, y «tu turno» suena', async () => {
    await conMusica();
    ctx.avanzar(10);
    motor.ocultar(true);
    expect(volumenMusica().rampas.at(-1)![1]).toBe(0);
    motor.efecto('tu-turno');
    await asentar();
    expect(ctx.de('tu-turno')).toHaveLength(1);
    ctx.avanzar(5);
    motor.ocultar(false);
    expect(volumenMusica().rampas.at(-1)![1]).toBe(0.22);
    // No ha dejado de correr: sigue donde iría.
    expect(ctx.de('musica-base')).toHaveLength(2);
  });

  it('con todo apagado no se activa el audio ni se trae nada', async () => {
    const apagado = { encendido: false, volumen: 0.3 };
    localStorage.setItem('fronteras:sonido', JSON.stringify({ musica: apagado, efectos: apagado }));
    await conMusica();
    motor.efecto('conquistar');
    await asentar();
    expect(crearContexto).not.toHaveBeenCalled();
    expect(traer).not.toHaveBeenCalled();
    // Y al encenderlo empieza sin recargar.
    cambiarCanal('musica', { encendido: true });
    await asentar();
    expect(ctx.de('musica-base')).toHaveLength(2);
    expect(pedidos()).toHaveLength(2);
  });

  it('apagar la música la para; cambiar su volumen no la reinicia', async () => {
    await conMusica();
    cambiarCanal('musica', { volumen: 0.4 });
    expect(volumenMusica().rampas.at(-1)![1]).toBe(0.4);
    expect(ctx.de('musica-base')).toHaveLength(2);
    cambiarCanal('musica', { encendido: false });
    expect(volumenMusica().rampas.at(-1)![1]).toBe(0);
    expect(ctx.de('musica-base').every((f) => f.stop.mock.calls.length === 1)).toBe(true);
  });

  it('nunca suenan más de tres efectos, y entra el más importante', async () => {
    await conMusica();
    for (const e of ['conquistar', 'reforzar', 'mover'] as const) motor.efecto(e);
    await asentar();
    motor.efecto('tocar');
    await asentar();
    expect(ctx.de('tocar')).toHaveLength(0);
    motor.efecto('traicion');
    await asentar();
    expect(ctx.de('traicion')).toHaveLength(1);
    expect(ctx.de('reforzar')[0]!.stop).toHaveBeenCalled();
    expect(ctx.de('conquistar')[0]!.stop).not.toHaveBeenCalled();
    ctx.avanzar(3);
    motor.efecto('tocar');
    await asentar();
    expect(ctx.de('tocar')).toHaveLength(1);
  });

  it('un efecto que tarda en cargar no suena a destiempo', async () => {
    tocarPagina();
    motor.efecto('conquistar');
    ctx.avanzar(1);
    await asentar();
    expect(ctx.de('conquistar')).toHaveLength(0);
  });

  it('con el audio bloqueado, el juego sigue igual y se vuelve a intentar', async () => {
    crearContexto.mockImplementation(() => {
      throw new Error('bloqueado');
    });
    await conMusica();
    expect(() => motor.efecto('conquistar')).not.toThrow();

    crearContexto.mockImplementation(() => ctx as unknown as AudioContext);
    ctx.state = 'suspended';
    ctx.resume.mockImplementation(() => Promise.reject(new Error('no')));
    tocarPagina();
    motor.efecto('conquistar');
    await asentar();
    // Lo que no ha podido sonar no se acumula para luego.
    expect(ctx.de('conquistar')).toHaveLength(0);
    ctx.state = 'running';
    motor.efecto('conquistar');
    await asentar();
    expect(ctx.de('conquistar')).toHaveLength(1);
  });

  it('si no llegan los archivos no suena nada, y se vuelven a pedir', async () => {
    traer.mockImplementation(() => Promise.reject(new Error('sin red')));
    await conMusica();
    motor.efecto('conquistar');
    await asentar();
    expect(ctx.fuentes).toHaveLength(0);
    traer.mockImplementation((url) =>
      Promise.resolve(new TextEncoder().encode(url).buffer as ArrayBuffer),
    );
    motor.efecto('conquistar');
    tocarPagina();
    await asentar();
    expect(ctx.de('conquistar')).toHaveLength(1);
  });
});

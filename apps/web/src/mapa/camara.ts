import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { MUNDO, type Punto } from './datos';

/** Pantalla = lienzo × `s` + (`x`, `y`). */
export interface Camara {
  s: number;
  x: number;
  y: number;
}

/** Hueco del mapa en la pantalla. `arriba` y `abajo` es lo que tapan las barras. */
export interface Zona {
  ancho: number;
  alto: number;
  arriba: number;
  abajo: number;
  /**
   * Cuánto puede separarse el mundo de esos bordes. Sin ello, lo del extremo norte o sur quedaría
   * sin remedio debajo de lo que flota sobre el mapa.
   */
  aire?: { arriba: number; abajo: number };
}

export interface Rectangulo {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Lo que debe quedar entre lo encuadrado y cada borde del hueco. */
export interface Margen {
  x: number;
  arriba: number;
  abajo: number;
}

const igualPorLados = (m: number | Margen): Margen =>
  typeof m === 'number' ? { x: m, arriba: m, abajo: m } : m;

const ESCALA_MAXIMA = 9;
/** Hasta dónde se acerca el mapa por su cuenta para enseñar los territorios propios. */
export const ESCALA_PROPIA = 1.6;
/** Cuánto se puede recortar el mundo para que llene el hueco sin dejar franjas vacías. */
const RECORTE_ADMITIDO = 1.25;
const MUNDO_ANCHO = MUNDO.x2 - MUNDO.x1;
const MUNDO_ALTO = MUNDO.y2 - MUNDO.y1;

const acotar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const altoUtil = (z: Zona) => Math.max(120, z.alto - z.arriba - z.abajo);

export function escalaMundo(z: Zona): number {
  const h = z.ancho / MUNDO_ANCHO;
  const v = altoUtil(z) / MUNDO_ALTO;
  const cubre = Math.max(h, v);
  const cabe = Math.min(h, v);
  return cubre <= cabe * RECORTE_ADMITIDO ? cubre : cabe;
}

function centrar(s: number, x: number, y: number, z: Zona): Camara {
  return { s, x: z.ancho / 2 - x * s, y: z.arriba + altoUtil(z) / 2 - y * s };
}

/** Mantiene la escala dentro de sus límites y el mundo dentro del hueco. */
export function limitar(c: Camara, z: Zona): Camara {
  const s = acotar(c.s, escalaMundo(z), ESCALA_MAXIMA);
  const { arriba, abajo } = z.aire ?? { arriba: 0, abajo: 0 };
  const eje = (
    valor: number,
    [min, max]: Punto,
    [desde, hasta]: Punto,
    [antes, despues]: Punto = [0, 0],
  ) => {
    const primero = desde - min * s;
    const ultimo = hasta - max * s;
    // Si cabe entero, va en el centro.
    const centro = (primero + ultimo) / 2;
    return ultimo > primero
      ? acotar(valor, centro - despues, centro + antes)
      : acotar(valor, ultimo - despues, primero + antes);
  };
  return {
    s,
    x: eje(c.x, [MUNDO.x1, MUNDO.x2], [0, z.ancho]),
    y: eje(c.y, [MUNDO.y1, MUNDO.y2], [z.arriba, z.arriba + altoUtil(z)], [arriba, abajo]),
  };
}

export const verMundo = (z: Zona): Camara =>
  limitar(centrar(escalaMundo(z), MUNDO_ANCHO / 2, (MUNDO.y1 + MUNDO.y2) / 2, z), z);

/** Se ve entero, aunque no esté centrado: las barras cambian de alto sin mover el mapa. */
export function seVeElMundo(c: Camara, z: Zona): boolean {
  const mundo = verMundo(z);
  const entero =
    MUNDO.y1 * c.s + c.y >= z.arriba && MUNDO.y2 * c.s + c.y <= z.alto - z.abajo;
  return iguales(c, mundo) || (entero && iguales({ ...c, y: mundo.y }, mundo));
}

/** Multiplica la escala dejando quieto el punto (px, py) de la pantalla. */
export function acercar(c: Camara, factor: number, px: number, py: number, z: Zona): Camara {
  const s = acotar(c.s * factor, escalaMundo(z), ESCALA_MAXIMA);
  const r = s / c.s;
  return limitar({ s, x: px - (px - c.x) * r, y: py - (py - c.y) * r }, z);
}

export function encuadrar(
  r: Rectangulo,
  z: Zona,
  margen: number | Margen,
  maximo = ESCALA_MAXIMA,
): Camara {
  const { x, arriba, abajo } = igualPorLados(margen);
  const s = Math.min(
    (z.ancho - 2 * x) / Math.max(1, r.x2 - r.x1),
    Math.max(40, altoUtil(z) - arriba - abajo) / Math.max(1, r.y2 - r.y1),
    maximo,
  );
  // Si con esa escala cabe el mundo entero en lo que queda libre, se centra el mundo.
  const libre = altoUtil(z) - arriba - abajo;
  const cabeElMundo = Math.max(s, escalaMundo(z)) * MUNDO_ALTO <= libre;
  const y = cabeElMundo ? (MUNDO.y1 + MUNDO.y2) / 2 : (r.y1 + r.y2) / 2;
  const c = centrar(Math.max(s, escalaMundo(z)), (r.x1 + r.x2) / 2, y, z);
  return limitar({ ...c, y: c.y + (arriba - abajo) / 2 }, z);
}

export function contorno(puntos: readonly Punto[]): Rectangulo {
  const xs = puntos.map((p) => p[0]);
  const ys = puntos.map((p) => p[1]);
  return { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
}

/** Desplaza lo justo para que los puntos queden a la vista; si no caben, los encuadra. */
export function asegurar(
  c: Camara,
  puntos: readonly Punto[],
  z: Zona,
  margen: number | Margen,
): Camara {
  if (!puntos.length) return c;
  const { x, arriba, abajo } = igualPorLados(margen);
  const r = contorno(puntos);
  if ((r.x2 - r.x1) * c.s > z.ancho - 2 * x || (r.y2 - r.y1) * c.s > altoUtil(z) - arriba - abajo)
    return encuadrar(r, z, margen);
  const dx = Math.max(0, x - (r.x1 * c.s + c.x)) || Math.min(0, z.ancho - x - (r.x2 * c.s + c.x));
  const fondo = z.arriba + altoUtil(z);
  const dy =
    Math.max(0, z.arriba + arriba - (r.y1 * c.s + c.y)) ||
    Math.min(0, fondo - abajo - (r.y2 * c.s + c.y));
  return dx || dy ? limitar({ ...c, x: c.x + dx, y: c.y + dy }, z) : c;
}

const iguales = (a: Camara, b: Camara) =>
  Math.abs(a.s - b.s) < 0.001 && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

const sinMovimiento = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Parte del mapa que se dibuja de más por cada lado, para arrastrar sin ver el borde. */
const SOBRANTE = 0.25;
const REPOSO_MS = 140;
const VUELO_MS = 320;
const UMBRAL_ARRASTRE = 8;
const TAMANO_POR_DEFECTO = { ancho: 1440, alto: 900 };

export interface ControlMapa {
  acercar: (factor: number) => void;
  desplazar: (dx: number, dy: number) => void;
  verMundo: () => void;
  /** Vuelve al encuadre con el que empieza. */
  verInicio: () => void;
  asegurar: (puntos: readonly Punto[]) => void;
  /** Como `asegurar`, pero también se acerca si los puntos quedan muy juntos. */
  acercarse: (puntos: readonly Punto[]) => void;
  /** Encuadra los puntos, aunque ya se vean. */
  centrar: (puntos: readonly Punto[]) => void;
  /** Hora del último gesto de la persona, para no moverle el mapa mientras lo usa. */
  ultimoGesto: () => number;
}

interface Opciones {
  arriba: number;
  abajo: number;
  /** Hueco que se deja al encuadrar, para lo que flota sobre el mapa. */
  margen: Margen;
  aire?: Zona['aire'];
  /** Encuadre de partida; por defecto, todo el mundo. */
  encuadreInicial?: (zona: Zona) => Camara;
}

/**
 * Cámara del mapa. Durante un gesto solo se transforma la capa ya dibujada y se recolocan los
 * rótulos; al parar, se vuelve a dibujar nítido a la nueva escala (`fija`).
 */
export function useCamara(
  marco: RefObject<HTMLDivElement | null>,
  capa: RefObject<HTMLDivElement | null>,
  { arriba, abajo, margen, aire, encuadreInicial = verMundo }: Opciones,
) {
  const [tamano, setTamano] = useState(TAMANO_POR_DEFECTO);
  const zona = useMemo<Zona>(
    () => ({ ...tamano, arriba, abajo, aire }),
    [tamano, arriba, abajo, aire],
  );
  const [fija, setFija] = useState<Camara>(() => encuadreInicial(zona));

  const actual = useRef(fija);
  const fijaRef = useRef(fija);
  const zonaRef = useRef(zona);
  const margenRef = useRef(margen);
  const inicial = useRef(encuadreInicial);
  const alInicio = useRef(true);
  const gesto = useRef(-Infinity);
  const reposo = useRef<ReturnType<typeof setTimeout>>(undefined);
  const vuelo = useRef(0);
  const volando = useRef(false);

  useLayoutEffect(() => {
    zonaRef.current = zona;
    margenRef.current = margen;
    inicial.current = encuadreInicial;
  });

  const pintar = useCallback(() => {
    const c = actual.current;
    const f = fijaRef.current;
    const { ancho, alto } = zonaRef.current;
    const r = c.s / f.s;
    const mx = ancho * SOBRANTE;
    const my = alto * SOBRANTE;
    if (capa.current) {
      const quieta = r === 1 && c.x === f.x && c.y === f.y;
      capa.current.style.willChange = quieta ? '' : 'transform';
      capa.current.style.transform = quieta
        ? ''
        : `translate(${mx - (mx + f.x) * r + c.x}px, ${my - (my + f.y) * r + c.y}px) scale(${r})`;
    }
    const estilo = marco.current?.style;
    estilo?.setProperty('--s', String(c.s));
    estilo?.setProperty('--x', `${c.x}px`);
    estilo?.setProperty('--y', `${c.y}px`);
  }, [capa, marco]);

  const fijar = useCallback(() => {
    clearTimeout(reposo.current);
    setFija(actual.current);
  }, []);

  const poner = useCallback(
    (c: Camara) => {
      actual.current = c;
      const f = fijaRef.current;
      const { ancho, alto } = zonaRef.current;
      const r = c.s / f.s;
      const izquierda = c.x - (ancho * SOBRANTE + f.x) * r;
      const arribaCapa = c.y - (alto * SOBRANTE + f.y) * r;
      const cubierto =
        izquierda <= 0 &&
        arribaCapa <= 0 &&
        izquierda + ancho * (1 + 2 * SOBRANTE) * r >= ancho &&
        arribaCapa + alto * (1 + 2 * SOBRANTE) * r >= alto;
      pintar();
      if (!cubierto || r > 2.5) fijar();
      else {
        clearTimeout(reposo.current);
        reposo.current = setTimeout(fijar, REPOSO_MS);
      }
    },
    [fijar, pintar],
  );

  // Antes de pintar en pantalla: la capa recién dibujada ya no necesita transformación.
  useLayoutEffect(() => {
    fijaRef.current = fija;
    pintar();
  }, [fija, zona, pintar]);

  const cancelarVuelo = () => {
    cancelAnimationFrame(vuelo.current);
    volando.current = false;
  };
  const volar = useCallback(
    (destino: Camara) => {
      cancelarVuelo();
      const origen = actual.current;
      if (iguales(origen, destino)) return;
      if (sinMovimiento()) return poner(destino);
      const comienzo = performance.now();
      const paso = (ahora: number) => {
        const t = Math.min(1, Math.max(0, (ahora - comienzo) / VUELO_MS));
        const e = 1 - (1 - t) ** 3;
        // La escala avanza en proporción y el encuadre acompaña al punto que queda quieto.
        const s = origen.s * (destino.s / origen.s) ** e;
        const p = destino.s === origen.s ? e : (s - origen.s) / (destino.s - origen.s);
        poner({
          s: t === 1 ? destino.s : s,
          x: origen.x + (destino.x - origen.x) * p,
          y: origen.y + (destino.y - origen.y) * p,
        });
        if (t < 1) vuelo.current = requestAnimationFrame(paso);
        else volando.current = false;
      };
      volando.current = true;
      vuelo.current = requestAnimationFrame(paso);
    },
    [poner],
  );
  useEffect(
    () => () => {
      cancelarVuelo();
      clearTimeout(reposo.current);
    },
    [],
  );

  const mover = useCallback(
    (destino: Camara, conVuelo: boolean) => {
      alInicio.current = false;
      gesto.current = Date.now();
      if (conVuelo) volar(destino);
      else {
        cancelarVuelo();
        poner(destino);
      }
    },
    [poner, volar],
  );

  // Tamaño del hueco. Sin tocar el mapa se mantiene el encuadre inicial al cambiar de tamaño.
  useLayoutEffect(() => {
    const elemento = marco.current;
    if (!elemento) return;
    const medir = () => {
      const { width, height } = elemento.getBoundingClientRect();
      if (width && height)
        setTamano((t) =>
          t.ancho === width && t.alto === height ? t : { ancho: width, alto: height },
        );
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [marco]);
  useLayoutEffect(() => {
    actual.current = alInicio.current
      ? inicial.current(zonaRef.current)
      : limitar(actual.current, zonaRef.current);
    setFija(actual.current);
    // Las barras cambian de alto al dar órdenes: eso no debe mover el mapa.
  }, [tamano, arriba]);

  // Rueda y gestos del ratón táctil: el navegador solo deja cancelarlos sin escucha pasiva.
  useEffect(() => {
    const elemento = marco.current;
    if (!elemento) return;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      const unidad = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1;
      const velocidad = e.ctrlKey ? 0.01 : 0.0018;
      const factor = Math.exp(-acotar(e.deltaY * unidad, -240, 240) * velocidad);
      const caja = elemento.getBoundingClientRect();
      mover(
        acercar(actual.current, factor, e.clientX - caja.left, e.clientY - caja.top, zonaRef.current),
        false,
      );
    };
    const evitar = (e: Event) => e.preventDefault();
    elemento.addEventListener('wheel', rueda, { passive: false });
    elemento.addEventListener('gesturestart', evitar);
    return () => {
      elemento.removeEventListener('wheel', rueda);
      elemento.removeEventListener('gesturestart', evitar);
    };
  }, [marco, mover]);

  // ---------- Arrastrar y pellizcar ----------

  const enHueco = useCallback(
    (e: { clientX: number; clientY: number }): Punto => {
      const caja = marco.current?.getBoundingClientRect();
      return [e.clientX - (caja?.left ?? 0), e.clientY - (caja?.top ?? 0)];
    },
    [marco],
  );
  const dedos = useRef(new Map<number, Punto>());
  const arrastre = useRef({ inicio: [0, 0] as Punto, activo: false, anular: false });

  const medida = () => {
    const [a, b] = [...dedos.current.values()];
    if (!a) return { x: 0, y: 0, d: 0 };
    if (!b) return { x: a[0], y: a[1], d: 0 };
    return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  };

  const gestos = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button > 0 || dedos.current.size === 2) return;
      dedos.current.set(e.pointerId, enHueco(e));
      if (dedos.current.size === 1)
        arrastre.current = {
          inicio: enHueco(e),
          activo: false,
          // Con el mapa en marcha, lo que hay bajo el dedo ya no es lo que se quería tocar.
          anular: volando.current && (e.target as Element).closest('[data-territorio]') !== null,
        };
      cancelarVuelo();
    },
    onPointerMove: (e: PointerEvent) => {
      if (!dedos.current.has(e.pointerId)) return;
      const punto = enHueco(e);
      const a = arrastre.current;
      if (!a.activo) {
        const lejos = Math.hypot(punto[0] - a.inicio[0], punto[1] - a.inicio[1]) > UMBRAL_ARRASTRE;
        if (dedos.current.size < 2 && !lejos) return;
        a.activo = true;
        for (const id of dedos.current.keys()) marco.current?.setPointerCapture?.(id);
      }
      const antes = medida();
      dedos.current.set(e.pointerId, punto);
      const ahora = medida();
      let c = actual.current;
      c = { ...c, x: c.x + ahora.x - antes.x, y: c.y + ahora.y - antes.y };
      const factor = antes.d && ahora.d ? ahora.d / antes.d : 1;
      mover(acercar(c, factor, ahora.x, ahora.y, zonaRef.current), false);
    },
    onPointerUp: (e: PointerEvent) => soltar(e),
    onPointerCancel: (e: PointerEvent) => soltar(e),
    /** Ni arrastrar ni parar el mapa cuentan como elegir un territorio. El teclado no lo anula. */
    onClickCapture: (e: MouseEvent) => {
      if (!arrastre.current.anular || !e.detail) return;
      arrastre.current.anular = false;
      e.stopPropagation();
      e.preventDefault();
    },
  };
  function soltar(e: PointerEvent) {
    if (!dedos.current.delete(e.pointerId) || dedos.current.size) return;
    if (!arrastre.current.activo) return;
    arrastre.current.activo = false;
    arrastre.current.anular = true;
    setTimeout(() => (arrastre.current.anular = false), 0);
  }

  const control = useMemo<ControlMapa>(
    () => ({
      acercar: (factor) => {
        const z = zonaRef.current;
        const cy = z.arriba + altoUtil(z) / 2;
        mover(acercar(actual.current, factor, z.ancho / 2, cy, z), true);
      },
      desplazar: (dx, dy) => {
        const c = actual.current;
        mover(limitar({ ...c, x: c.x + dx, y: c.y + dy }, zonaRef.current), true);
      },
      verMundo: () => mover(verMundo(zonaRef.current), true),
      verInicio: () => {
        mover(inicial.current(zonaRef.current), true);
        alInicio.current = true;
      },
      asegurar: (puntos) => {
        const destino = asegurar(actual.current, puntos, zonaRef.current, margenRef.current);
        if (iguales(destino, actual.current)) return;
        alInicio.current = false;
        volar(destino);
      },
      acercarse: (puntos) => {
        const z = zonaRef.current;
        const c = actual.current;
        const cerca = encuadrar(contorno(puntos), z, margenRef.current, ESCALA_PROPIA);
        const destino =
          cerca.s > c.s * 1.15 ? cerca : asegurar(c, puntos, z, margenRef.current);
        if (iguales(destino, c)) return;
        alInicio.current = false;
        volar(destino);
      },
      centrar: (puntos) => {
        alInicio.current = false;
        volar(encuadrar(contorno(puntos), zonaRef.current, margenRef.current, ESCALA_PROPIA));
      },
      ultimoGesto: () => gesto.current,
    }),
    [mover, volar],
  );

  /** De un punto del lienzo a uno del hueco, tal como está ahora el mapa. */
  const proyectar = useCallback(([x, y]: Punto): Punto => {
    const c = actual.current;
    return [x * c.s + c.x, y * c.s + c.y];
  }, []);

  return {
    fija,
    zona,
    enMundo: seVeElMundo(fija, zona),
    gestos,
    control,
    enHueco,
    proyectar,
  };
}

export const margenCapa = (z: Zona) => ({ x: z.ancho * SOBRANTE, y: z.alto * SOBRANTE });

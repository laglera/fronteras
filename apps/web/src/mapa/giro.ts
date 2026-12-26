import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import { usePantallaEstrecha, useCondicion } from '../ganchos';
import { LIENZO, type Punto } from './datos';

/** Teselas del fondo nocturno, en unidades del lienzo. Las corta scripts/fondos.mjs. */
export const TESELA = { lado: 180, columnas: 8, filas: 4, arriba: 30 } as const;
/** Lo que siempre cabe en el hueco: de entrada, Europa. */
const VISTA = { ancho: 450, alto: 431 } as const;
const EUROPA: Punto = [733, 306.5];
/** Cuánto se carga más allá de lo que se ve, para que llegue antes de asomar. */
const ANTICIPO = 40;
/** Unidades por segundo: da la vuelta al mundo en ocho minutos. */
export const VELOCIDAD = 3;
/** Treinta pasos por segundo se ven seguidos y gastan la mitad que los sesenta de la pantalla. */
const PASOS = 30;
/** Lo que espera quieto después de soltarlo. */
export const PAUSA_MS = 4_000;
const UMBRAL_ARRASTRE = 5;

export interface Hueco {
  ancho: number;
  alto: number;
}

/** Teselas que hay que tener puestas. Las columnas siguen contando al dar la vuelta. */
export interface Cuadricula {
  c1: number;
  c2: number;
  f1: number;
  f2: number;
}

const acotar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Lado de una tesela en pantalla. Entero, para que no se vean las uniones. */
export const ladoTesela = ({ ancho, alto }: Hueco): number =>
  Math.ceil(TESELA.lado * Math.max(ancho / VISTA.ancho, alto / VISTA.alto));

/** Hacia los lados no hay tope; hacia los polos, donde acaba la imagen. */
export function limitarCentro([x, y]: Punto, hueco: Hueco): Punto {
  const medio = (hueco.alto / ladoTesela(hueco)) * (TESELA.lado / 2);
  const abajo = TESELA.arriba + TESELA.filas * TESELA.lado;
  return [x, acotar(y, TESELA.arriba + medio, abajo - medio)];
}

export function cuadricula([x, y]: Punto, hueco: Hueco): Cuadricula {
  const unidades = TESELA.lado / ladoTesela(hueco);
  const dx = (hueco.ancho / 2) * unidades + ANTICIPO;
  const dy = (hueco.alto / 2) * unidades + ANTICIPO;
  const fila = (v: number) =>
    acotar(Math.floor((v - TESELA.arriba) / TESELA.lado), 0, TESELA.filas - 1);
  return {
    c1: Math.floor((x - dx) / TESELA.lado),
    c2: Math.floor((x + dx) / TESELA.lado),
    f1: fila(y - dy),
    f2: fila(y + dy),
  };
}

/** Columna del mundo que toca en una posición, también al otro lado del Pacífico. */
export const columnaReal = (c: number): number =>
  ((c % TESELA.columnas) + TESELA.columnas) % TESELA.columnas;

const iguales = (a: Cuadricula, b: Cuadricula) =>
  a.c1 === b.c1 && a.c2 === b.c2 && a.f1 === b.f1 && a.f2 === b.f2;

/** Dónde se quedó: al pasar de una pantalla a otra, el mundo no da un salto. */
let ultimo = EUROPA;

/** Pestaña oculta, mapa fuera de la pantalla o alguien escribiendo en un móvil. */
function useDescanso(marco: RefObject<HTMLElement | null>): boolean {
  const estrecha = usePantallaEstrecha();
  const tactil = useCondicion('(pointer: coarse)');
  const [oculta, setOculta] = useState(document.hidden);
  const [fuera, setFuera] = useState(false);
  const [escribiendo, setEscribiendo] = useState(false);
  useEffect(() => {
    const mirar = () => setOculta(document.hidden);
    const foco = () => setEscribiendo(document.activeElement instanceof HTMLInputElement);
    // Al perder el foco, el siguiente elemento aún no lo tiene.
    const sinFoco = () => setTimeout(foco, 0);
    foco();
    document.addEventListener('visibilitychange', mirar);
    document.addEventListener('focusin', foco);
    document.addEventListener('focusout', sinFoco);
    return () => {
      document.removeEventListener('visibilitychange', mirar);
      document.removeEventListener('focusin', foco);
      document.removeEventListener('focusout', sinFoco);
    };
  }, []);
  useEffect(() => {
    if (!marco.current || typeof IntersectionObserver === 'undefined') return;
    const observador = new IntersectionObserver((e) => setFuera(!e.at(-1)!.isIntersecting));
    observador.observe(marco.current);
    return () => observador.disconnect();
  }, [marco]);
  return oculta || fuera || (escribiendo && (estrecha || tactil));
}

/**
 * Hace girar el mundo muy despacio y deja arrastrarlo. El movimiento es una animación del navegador
 * sobre una capa ya dibujada: aquí solo se trabaja cuando hay que poner otra columna de teselas.
 */
export function useGiro(marco: RefObject<HTMLElement | null>, capa: RefObject<HTMLElement | null>) {
  const [hueco, setHueco] = useState<Hueco | null>(null);
  const [teselas, setTeselas] = useState<Cuadricula | null>(null);
  const [agarrado, setAgarrado] = useState(false);
  const quieto = useCondicion('(prefers-reduced-motion: reduce)');
  const descansa = useDescanso(marco);
  const centro = useRef(ultimo);
  const dedo = useRef<{
    id: number;
    desde: Punto;
    centro: Punto;
    activo: boolean;
  } | null>(null);
  const reposo = useRef<ReturnType<typeof setTimeout>>(undefined);

  useLayoutEffect(() => {
    const elemento = marco.current;
    if (!elemento) return;
    const medir = () => {
      const { width: ancho, height: alto } = elemento.getBoundingClientRect();
      if (ancho && alto)
        setHueco((h) => (h?.ancho === ancho && h.alto === alto ? h : { ancho, alto }));
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [marco]);

  const transformacion = useCallback(([x, y]: Punto, h: Hueco) => {
    const s = ladoTesela(h) / TESELA.lado;
    return `translate3d(${h.ancho / 2 - x * s}px, ${h.alto / 2 - (y - TESELA.arriba) * s}px, 0)`;
  }, []);

  const poner = useCallback(
    (destino: Punto, h: Hueco) => {
      const c = limitarCentro(destino, h);
      centro.current = c;
      ultimo = [((c[0] % LIENZO.ancho) + LIENZO.ancho) % LIENZO.ancho, c[1]];
      if (capa.current) capa.current.style.transform = transformacion(c, h);
      const nuevas = cuadricula(c, h);
      setTeselas((t) => (t && iguales(t, nuevas) ? t : nuevas));
    },
    [capa, transformacion],
  );

  useLayoutEffect(() => {
    if (hueco) poner(centro.current, hueco);
  }, [hueco, poner]);

  const gira = hueco !== null && !quieto && !descansa && !agarrado;
  useEffect(() => {
    const elemento = capa.current;
    if (!gira || !hueco || !elemento?.animate) return;
    let animacion: Animation;
    const avanzar = () => {
      const [x, y] = centro.current;
      // Hasta que asoma la columna siguiente.
      const borde = (hueco.ancho / 2 / ladoTesela(hueco)) * TESELA.lado + ANTICIPO;
      const tramo = (cuadricula(centro.current, hueco).c2 + 1) * TESELA.lado - borde - x + 0.01;
      const segundos = tramo / VELOCIDAD;
      animacion = elemento.animate(
        [
          { transform: transformacion([x, y], hueco) },
          { transform: transformacion([x + tramo, y], hueco) },
        ],
        {
          duration: segundos * 1000,
          easing: `steps(${Math.ceil(segundos * PASOS)})`,
          fill: 'forwards',
        },
      );
      animacion.onfinish = () => {
        poner([x + tramo, y], hueco);
        animacion.cancel();
        avanzar();
      };
    };
    avanzar();
    return () => {
      const [x, y] = centro.current;
      const andado = (Number(animacion.currentTime ?? 0) / 1000) * VELOCIDAD;
      animacion.onfinish = null;
      poner([x + andado, y], hueco);
      animacion.cancel();
    };
  }, [gira, hueco, capa, poner, transformacion]);

  useEffect(() => () => clearTimeout(reposo.current), []);

  const soltar = (e: PointerEvent) => {
    if (dedo.current?.id !== e.pointerId) return;
    dedo.current = null;
    reposo.current = setTimeout(() => setAgarrado(false), PAUSA_MS);
  };
  const gestos = {
    onPointerDown: (e: PointerEvent) => {
      if (e.button > 0 || !e.isPrimary) return;
      clearTimeout(reposo.current);
      setAgarrado(true);
      dedo.current = {
        id: e.pointerId,
        desde: [e.clientX, e.clientY],
        centro: centro.current,
        activo: false,
      };
    },
    onPointerMove: (e: PointerEvent) => {
      const d = dedo.current;
      if (d?.id !== e.pointerId || !hueco) return;
      const [dx, dy] = [e.clientX - d.desde[0], e.clientY - d.desde[1]];
      if (!d.activo) {
        // Con el dedo, un gesto que empieza hacia arriba o hacia abajo es para la página.
        const largo = e.pointerType === 'mouse' ? Math.hypot(dx, dy) : Math.abs(dx);
        if (largo < UMBRAL_ARRASTRE) return;
        // Al agarrarlo se paró: se cuenta desde donde quedó.
        dedo.current = {
          ...d,
          desde: [e.clientX, e.clientY],
          centro: centro.current,
          activo: true,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        return;
      }
      const u = TESELA.lado / ladoTesela(hueco);
      poner([d.centro[0] - dx * u, d.centro[1] - dy * u], hueco);
    },
    onPointerUp: soltar,
    onPointerCancel: soltar,
  };

  return { hueco, teselas, gestos };
}

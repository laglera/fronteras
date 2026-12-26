import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';

const CONSULTA_ESTRECHA = '(max-width: 760px), (max-height: 500px)';
const CONSULTA_BAJA = '(min-width: 600px) and (max-height: 500px)';

export function useCondicion(condicion: string): boolean {
  const suscribir = useCallback(
    (alCambiar: () => void) => {
      const consulta = window.matchMedia?.(condicion);
      consulta?.addEventListener('change', alCambiar);
      return () => consulta?.removeEventListener('change', alCambiar);
    },
    [condicion],
  );
  return useSyncExternalStore(suscribir, () => window.matchMedia?.(condicion).matches ?? false);
}

export const usePantallaEstrecha = () => useCondicion(CONSULTA_ESTRECHA);
/** Un móvil en horizontal. */
export const usePantallaBaja = () => useCondicion(CONSULTA_BAJA);

/** Alto en píxeles de un elemento, al día aunque cambie su contenido. */
export function useAlto(
  ref: RefObject<HTMLElement | null>,
  inicial: number,
  /** Debe cambiar cuando el elemento aparece o lo sustituye otro: si no, se seguiría midiendo el de antes. */
  cual: unknown = null,
): number {
  const [alto, setAlto] = useState(inicial);
  useLayoutEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    const medir = () => {
      // Sin contar las transformaciones: mientras algo entra con una animación, aún no tiene su tamaño.
      const { offsetHeight } = elemento;
      if (offsetHeight) setAlto(offsetHeight);
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [ref, cual]);
  return alto;
}

/** Segundos hasta `finMs` según el reloj del servidor; null si no hay límite. */
export function useSegundos(finMs: number | null, desfaseMs: number): number | null {
  const calcular = () =>
    finMs === null ? null : Math.max(0, Math.ceil((finMs - Date.now() - desfaseMs) / 1000));
  const [, repintar] = useState(0);
  useEffect(() => {
    if (finMs === null) return;
    const intervalo = setInterval(() => repintar((n) => n + 1), 250);
    return () => clearInterval(intervalo);
  }, [finMs]);
  return calcular();
}

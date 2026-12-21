import { BALANCE } from '@fronteras/shared';

const MAXIMO_32_BITS = 0xffffffff;

/** Generador mulberry32. Devuelve un entero de 32 bits sin signo y el estado siguiente. */
export function siguienteAzar(azar: number): { valor: number; azar: number } {
  const siguiente = (azar + 0x6d2b79f5) >>> 0;
  let x = siguiente;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return { valor: (x ^ (x >>> 14)) >>> 0, azar: siguiente };
}

/**
 * Número entre 0 y 1, sin llegar a 1, que depende solo del texto. Da variedad a las decisiones del
 * bot sin gastar el azar de la partida.
 */
export function azarDeTexto(texto: string): number {
  let azar = 0;
  for (let i = 0; i < texto.length; i++) azar = siguienteAzar(azar ^ texto.charCodeAt(i)).valor;
  return azar / (MAXIMO_32_BITS + 1);
}

/** Convierte un entero de 32 bits en un factor de combate. Los dos extremos son alcanzables. */
export function factorCombate(valor: number): number {
  const { azarMin, azarMax } = BALANCE.combate;
  const t = valor / MAXIMO_32_BITS;
  return Math.min(azarMax, Math.max(azarMin, azarMin * (1 - t) + azarMax * t));
}

/** Copia barajada (Fisher-Yates). */
export function barajar<T>(lista: readonly T[], azarInicial: number): { lista: T[]; azar: number } {
  const copia = [...lista];
  let azar = azarInicial;
  for (let i = copia.length - 1; i > 0; i--) {
    const tirada = siguienteAzar(azar);
    azar = tirada.azar;
    const j = Math.floor((tirada.valor / (MAXIMO_32_BITS + 1)) * (i + 1));
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return { lista: copia, azar };
}

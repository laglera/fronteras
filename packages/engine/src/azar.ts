const MAXIMO_32_BITS = 0xffffffff;

/** Generador mulberry32. Devuelve un entero de 32 bits sin signo y el estado siguiente. */
function siguienteAzar(azar: number): { valor: number; azar: number } {
  const siguiente = (azar + 0x6d2b79f5) >>> 0;
  let x = siguiente;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return { valor: (x ^ (x >>> 14)) >>> 0, azar: siguiente };
}

/**
 * Número entre 0 y 1, sin llegar a 1, que depende solo del texto. Da variedad a las decisiones del
 * bot.
 */
export function azarDeTexto(texto: string): number {
  let azar = 0;
  for (let i = 0; i < texto.length; i++) azar = siguienteAzar(azar ^ texto.charCodeAt(i)).valor;
  return azar / (MAXIMO_32_BITS + 1);
}

/** Copia barajada (Fisher-Yates). */
export function barajar<T>(lista: readonly T[], semilla: number): T[] {
  const copia = [...lista];
  let azar = semilla;
  for (let i = copia.length - 1; i > 0; i--) {
    const tirada = siguienteAzar(azar);
    azar = tirada.azar;
    const j = Math.floor((tirada.valor / (MAXIMO_32_BITS + 1)) * (i + 1));
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia;
}

import { esquemaApodo, esquemaToken } from '@fronteras/shared';

/*
 * Lo que se recuerda en este navegador. Si localStorage no está disponible (ventana privada
 * estricta, datos bloqueados), se guarda en memoria y dura lo que dure la página.
 */

const memoria = new Map<string, string>();

function leer(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave) ?? memoria.get(clave) ?? null;
  } catch {
    return memoria.get(clave) ?? null;
  }
}

function escribir(clave: string, valor: string): void {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    memoria.set(clave, valor);
  }
}

function borrar(clave: string): void {
  memoria.delete(clave);
  try {
    window.localStorage.removeItem(clave);
  } catch {
    // Ya no está en memoria.
  }
}

const CLAVE_AVISOS = 'fronteras:avisos';

/** Qué aviso de la primera partida ya se ha visto. */
export const leerAvisos = () => leer(CLAVE_AVISOS) ?? '';
export const guardarAvisos = (vistos: string) => escribir(CLAVE_AVISOS, vistos);

const CLAVE_SONIDO = 'fronteras:sonido';

/** Preferencias de música y efectos, tal como se guardaron. */
export const leerSonido = () => leer(CLAVE_SONIDO) ?? '';
export const guardarSonido = (preferencias: string) => escribir(CLAVE_SONIDO, preferencias);

const claveToken = (codigo: string) => `fronteras:token:${codigo}`;
const CLAVE_APODO = 'fronteras:apodo';

export function leerToken(codigo: string): string | undefined {
  const token = esquemaToken.safeParse(leer(claveToken(codigo)));
  return token.success ? token.data : undefined;
}
export const guardarToken = (codigo: string, token: string) => escribir(claveToken(codigo), token);
export const olvidarToken = (codigo: string) => borrar(claveToken(codigo));

export function leerApodo(): string {
  const apodo = esquemaApodo.safeParse(leer(CLAVE_APODO));
  return apodo.success ? apodo.data : '';
}
export const guardarApodo = (apodo: string) => escribir(CLAVE_APODO, apodo);

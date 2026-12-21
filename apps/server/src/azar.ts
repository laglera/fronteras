import { ALFABETO_CODIGO, LIMITES } from '@fronteras/shared';

/** Mayor múltiplo del alfabeto que cabe en un byte: los valores a partir de él se descartan. */
const LIMITE_BYTE = 256 - (256 % ALFABETO_CODIGO.length);

export function nuevoCodigo(): string {
  let codigo = '';
  while (codigo.length < LIMITES.longitudCodigo) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte < LIMITE_BYTE && codigo.length < LIMITES.longitudCodigo) {
        codigo += ALFABETO_CODIGO[byte % ALFABETO_CODIGO.length];
      }
    }
  }
  return codigo;
}

/** 256 bits en base64url: 43 caracteres. */
export function nuevoToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function nuevaSemilla(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

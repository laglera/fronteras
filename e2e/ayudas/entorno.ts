/** Puertos propios, distintos de los de desarrollo, para no chocar con una sesión abierta. */
export const PUERTOS = {
  web: Number(process.env.PUERTO_WEB ?? 5230),
  servidor: Number(process.env.PUERTO_SERVIDOR ?? 8830),
  inspector: Number(process.env.PUERTO_INSPECTOR ?? 9330),
} as const;

/** Con el montaje de publicación, la web y las partidas comparten dirección. */
export const PUBLICACION = process.env.MONTAJE === 'publicacion';

export const URL_WEB = `http://localhost:${PUERTOS.web}`;
export const URL_SOCKET = `ws://localhost:${PUBLICACION ? PUERTOS.web : PUERTOS.servidor}`;

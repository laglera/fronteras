import {
  esquemaRespuestaCrear,
  esquemaRespuestaError,
  MENSAJE_SIN_PLAZAS_HOY,
  RUTAS,
} from '@fronteras/shared';

export type ResultadoCrear = { ok: true; codigo: string } | { ok: false; mensaje: string };

/**
 * Con el plan gratuito agotado, a /api no contesta el juego sino Cloudflare: con la portada, con un
 * «método no permitido» o con una página de error propia.
 */
const sinPlan = ({ ok, status }: Response, cuerpo: unknown) =>
  cuerpo === null && (ok || [404, 405, 429].includes(status));

const leerCuerpo = (respuesta: Response): Promise<unknown> => respuesta.json().catch(() => null);

/** Para cuando un WebSocket no llega a abrirse, que el navegador no dice por qué. */
export async function planAgotado(): Promise<boolean> {
  try {
    const respuesta = await fetch(RUTAS.crearPartida);
    return sinPlan(respuesta, await leerCuerpo(respuesta));
  } catch {
    return false;
  }
}

export async function crearPartida(): Promise<ResultadoCrear> {
  try {
    const respuesta = await fetch(RUTAS.crearPartida, { method: 'POST' });
    const cuerpo = await leerCuerpo(respuesta);
    const creada = esquemaRespuestaCrear.safeParse(cuerpo);
    if (respuesta.ok && creada.success) return { ok: true, codigo: creada.data.codigo };
    if (sinPlan(respuesta, cuerpo)) return { ok: false, mensaje: MENSAJE_SIN_PLAZAS_HOY };
    const error = esquemaRespuestaError.safeParse(cuerpo);
    return {
      ok: false,
      mensaje: error.success
        ? error.data.mensaje
        : 'El servidor no ha podido crear la partida. Prueba otra vez en unos segundos.',
    };
  } catch {
    return { ok: false, mensaje: 'No hay conexión con el servidor. Revisa tu red y reinténtalo.' };
  }
}

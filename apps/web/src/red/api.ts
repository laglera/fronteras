import { esquemaRespuestaCrear, esquemaRespuestaError, RUTAS } from '@fronteras/shared';

export type ResultadoCrear = { ok: true; codigo: string } | { ok: false; mensaje: string };

export async function crearPartida(): Promise<ResultadoCrear> {
  try {
    const respuesta = await fetch(RUTAS.crearPartida, { method: 'POST' });
    const cuerpo: unknown = await respuesta.json().catch(() => null);
    const creada = esquemaRespuestaCrear.safeParse(cuerpo);
    if (respuesta.ok && creada.success) return { ok: true, codigo: creada.data.codigo };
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

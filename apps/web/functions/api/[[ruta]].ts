import type { RespuestaError } from '@fronteras/shared';

interface Entorno {
  /** El Worker de las partidas. Las vistas previas no lo tienen. */
  PARTIDAS?: { fetch(peticion: Request): Promise<Response> };
  /** La única dirección desde la que se puede jugar. Sin ella, en local, vale cualquiera. */
  ANFITRION?: string;
}

/** Pasa a las partidas todo lo que llega a /api, también los WebSocket. */
export async function onRequest({ request, env }: { request: Request; env: Entorno }): Promise<Response> {
  const otraDireccion = env.ANFITRION && new URL(request.url).hostname !== env.ANFITRION;
  if (!env.PARTIDAS || otraDireccion) {
    const error: RespuestaError = {
      codigo: 'noEncontrado',
      mensaje: 'Desde esta dirección no se puede jugar.',
    };
    return Response.json(error, { status: 404 });
  }
  return env.PARTIDAS.fetch(request);
}

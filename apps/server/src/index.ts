import { motor } from '@fronteras/engine';
import { esquemaCodigo, RUTAS, type RespuestaCrear } from '@fronteras/shared';
import { conCodigoLibre } from './azar';
import { colaGlobal } from './cola';
import {
  MENSAJE_ERROR_INTERNO,
  registrarError,
  respuestaError,
  salaInexistente,
  socketRechazado,
} from './errores';
import { PartidaBase } from './partida';

export { Cola } from './cola';

export class Partida extends PartidaBase {
  protected readonly motor = motor;
}

const RUTA_SOCKET = /^\/api\/partidas\/([^/]+)\/ws$/;

async function crearPartida(env: Env): Promise<Response> {
  const { codigo } = await conCodigoLibre(async (codigo) =>
    (await env.PARTIDAS.getByName(codigo).crear(codigo, 'privada')) ? true : null,
  );
  return Response.json({ codigo } satisfies RespuestaCrear, { status: 201 });
}

const esWebSocket = (request: Request) =>
  request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

async function atender(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === RUTAS.crearPartida && request.method === 'POST') return crearPartida(env);

  const socket = RUTA_SOCKET.exec(pathname);
  const esCola = pathname === RUTAS.socketCola;
  if (socket || esCola) {
    if (!esWebSocket(request)) {
      return respuestaError(426, 'mensajeInvalido', 'Esta ruta solo admite WebSocket.');
    }
    if (!socket) return colaGlobal(env).fetch(request);
    const codigo = esquemaCodigo.safeParse(socket[1]);
    if (!codigo.success) return socketRechazado(salaInexistente());
    return env.PARTIDAS.getByName(codigo.data).fetch(request);
  }

  return respuestaError(404, 'noEncontrado', 'Ruta desconocida.');
}

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await atender(request, env);
    } catch (error) {
      registrarError('petición', error);
      return respuestaError(500, 'errorInterno', MENSAJE_ERROR_INTERNO);
    }
  },
} satisfies ExportedHandler<Env>;

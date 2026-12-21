import { motor } from '@fronteras/engine';
import { esquemaCodigo, RUTAS, type RespuestaCrear } from '@fronteras/shared';
import { nuevoCodigo } from './azar';
import {
  MENSAJE_ERROR_INTERNO,
  registrarError,
  respuestaError,
  salaInexistente,
  socketRechazado,
} from './errores';
import { PartidaBase } from './partida';

export class Partida extends PartidaBase {
  protected readonly motor = motor;
}

const RUTA_SOCKET = /^\/api\/partidas\/([^/]+)\/ws$/;
const INTENTOS_CODIGO = 5;

async function crearPartida(env: Env): Promise<Response> {
  for (let i = 0; i < INTENTOS_CODIGO; i++) {
    const codigo = nuevoCodigo();
    if (await env.PARTIDAS.getByName(codigo).crear(codigo, 'privada')) {
      return Response.json({ codigo } satisfies RespuestaCrear, { status: 201 });
    }
  }
  throw new Error('No se ha encontrado un código libre.');
}

async function atender(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === RUTAS.crearPartida && request.method === 'POST') return crearPartida(env);

  const socket = RUTA_SOCKET.exec(pathname);
  if (socket) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return respuestaError(426, 'mensajeInvalido', 'Esta ruta solo admite WebSocket.');
    }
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

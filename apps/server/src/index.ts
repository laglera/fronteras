import { motor } from '@fronteras/engine';
import { esquemaCodigo, RUTAS, type RespuestaCrear } from '@fronteras/shared';
import { aforoGlobal, CABECERA_CONEXION, rechazoDe, siCabe } from './aforo';
import { conCodigoLibre } from './azar';
import { colaGlobal } from './cola';
import {
  comoRechazo,
  MENSAJE_ERROR_INTERNO,
  registrarError,
  respuestaError,
  salaInexistente,
  socketRechazado,
} from './errores';
import { PartidaBase } from './partida';

export { Aforo } from './aforo';
export { Cola } from './cola';

export class Partida extends PartidaBase {
  protected readonly motor = motor;
}

const RUTA_SOCKET = /^\/api\/partidas\/([^/]+)\/ws$/;

/** Sin cabecera, todas las peticiones cuentan como una sola conexión: nadie se libra del límite. */
const direccionDe = (request: Request) =>
  request.headers.get(CABECERA_CONEXION) || 'desconocida';

async function crearPartida(request: Request, env: Env): Promise<Response> {
  const negativa = await siCabe(aforoGlobal(env)?.crearSala(direccionDe(request)));
  if (negativa) {
    const { codigo, message } = rechazoDe(negativa);
    return respuestaError(negativa === 'demasiadasPartidas' ? 429 : 503, codigo, message);
  }
  const { codigo } = await conCodigoLibre(async (codigo) =>
    (await env.PARTIDAS.getByName(codigo).crear(codigo, 'privada')) ? true : null,
  );
  return Response.json({ codigo } satisfies RespuestaCrear, { status: 201 });
}

async function buscarPartida(request: Request, env: Env): Promise<Response> {
  const consulta = await aforoGlobal(env)?.consultar(direccionDe(request));
  if (consulta?.negativa) return socketRechazado(rechazoDe(consulta.negativa));
  const peticion = new Request(request);
  peticion.headers.set(CABECERA_CONEXION, consulta?.conexion ?? '');
  return colaGlobal(env).fetch(peticion);
}

const esWebSocket = (request: Request) =>
  request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

async function atender(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === RUTAS.crearPartida && request.method === 'POST') return crearPartida(request, env);

  const socket = RUTA_SOCKET.exec(pathname);
  const esCola = pathname === RUTAS.socketCola;
  if (socket || esCola) {
    if (!esWebSocket(request)) {
      return respuestaError(426, 'mensajeInvalido', 'Esta ruta solo admite WebSocket.');
    }
    if (!socket) return buscarPartida(request, env);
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
      const rechazo = comoRechazo(error);
      if (rechazo && esWebSocket(request)) return socketRechazado(rechazo);
      if (rechazo) return respuestaError(503, rechazo.codigo, rechazo.message);
      return respuestaError(500, 'errorInterno', MENSAJE_ERROR_INTERNO);
    }
  },
} satisfies ExportedHandler<Env>;

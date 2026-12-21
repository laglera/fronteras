import {
  BALANCE,
  type ErrorMotor,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type OperacionDiplomatica,
  type Pacto,
  type Propuesta,
  type ResultadoMotor,
  type Tablero,
  type VistaPartida,
} from '@fronteras/shared';
import { error, errorDeParticipante } from './errores';
import { errorDeFirma, retirarPropuestasImposibles } from './pactos';
import { clonarEstado, jugadorDe, limitarLealtad, territoriosDe } from './tablero';

const REGLAS = BALANCE.pactos;

type OperacionDe<T extends OperacionDiplomatica['tipo']> = Extract<
  OperacionDiplomatica,
  { tipo: T }
>;

/** Lo que tienen en común el estado del servidor y la vista de un jugador. */
type Mesa = Tablero & { propuestas: Propuesta[] };

const propuestaRecibida = (mesa: Mesa, yo: JugadorId, id: string) =>
  mesa.propuestas.find((p) => p.id === id && p.para === yo);

const pactoPropio = (mesa: Mesa, yo: JugadorId, id: string) =>
  mesa.pactos.find((p) => p.id === id && p.jugadores.includes(yo));

function errorDeProponer(
  mesa: Mesa,
  yo: JugadorId,
  { para, pacto: tipo }: OperacionDe<'proponer'>,
): ErrorMotor | null {
  const previo = errorDeFirma(mesa, yo, para, tipo);
  if (previo) return previo;
  const { apodo } = jugadorDe(mesa, para);
  for (const p of mesa.propuestas) {
    if (p.tipo !== tipo) continue;
    if (p.de === yo && p.para === para) {
      return error('propuestaDuplicada', `Ya se lo has propuesto a ${apodo}: espera su respuesta.`);
    }
    if (p.de === para && p.para === yo) {
      return error('propuestaDuplicada', `${apodo} ya te ha propuesto lo mismo: respóndele.`);
    }
  }
  return null;
}

/** Única validación de las operaciones: la comparten el motor, la interfaz y el bot. */
function validarDiplomacia(
  mesa: Mesa,
  yo: JugadorId,
  operacion: OperacionDiplomatica,
): ErrorMotor | null {
  const previo = errorDeParticipante(mesa, yo);
  if (previo) return previo;
  switch (operacion.tipo) {
    case 'proponer':
      return errorDeProponer(mesa, yo, operacion);
    case 'responder': {
      // El mismo mensaje si no existe o si es de otros: no se dice nada de propuestas ajenas.
      const propuesta = propuestaRecibida(mesa, yo, operacion.propuestaId);
      if (!propuesta) return error('propuestaDesconocida', 'Esa propuesta ya no está disponible.');
      return operacion.aceptar ? errorDeFirma(mesa, yo, propuesta.de, propuesta.tipo) : null;
    }
    case 'cancelar':
    case 'traicionar': {
      const pacto = pactoPropio(mesa, yo, operacion.pactoId);
      if (!pacto) return error('pactoDesconocido', 'No tienes ese pacto o ya ha terminado.');
      return operacion.tipo === 'cancelar' && pacto.canceladoPor !== null
        ? error(
            'pactoYaCancelado',
            `El pacto ya está cancelado: termina al acabar la ronda ${pacto.hastaRonda}.`,
          )
        : null;
    }
  }
}

export function comprobarDiplomacia(
  vista: VistaPartida,
  operacion: OperacionDiplomatica,
): ErrorMotor | null {
  return validarDiplomacia(vista, vista.yo, operacion);
}

function proponer(
  estado: EstadoPartida,
  de: JugadorId,
  { para, pacto: tipo }: OperacionDe<'proponer'>,
  eventos: Evento[],
): void {
  // Si ya está jugando su turno, cuenta el siguiente: debe tener uno entero para pensarlo.
  const turnosDePlazo = estado.turno.jugadorId === para ? 2 : 1;
  const propuesta: Propuesta = {
    // Sin contador: un salto en la numeración delataría a los demás que hay propuestas ajenas.
    id: `${tipo}-${de}-${para}-${estado.turno.numero}`,
    tipo,
    de,
    para,
    caducaConTurnos: jugadorDe(estado, para).turnosTerminados + turnosDePlazo,
  };
  estado.propuestas.push(propuesta);
  eventos.push({ tipo: 'pactoPropuesto', propuesta });
}

function responder(
  estado: EstadoPartida,
  propuesta: Propuesta,
  aceptar: boolean,
  eventos: Evento[],
): void {
  estado.propuestas = estado.propuestas.filter((p) => p !== propuesta);
  if (!aceptar) {
    eventos.push({ tipo: 'pactoRechazado', propuesta });
    return;
  }
  const { tipo, de, para } = propuesta;
  const pacto: Pacto = {
    id: `pacto-${estado.siguienteId++}`,
    tipo,
    jugadores: [de, para],
    hastaRonda: estado.ronda + REGLAS.rondasExtra[tipo],
    canceladoPor: null,
  };
  estado.pactos.push(pacto);
  eventos.push({ tipo: 'pactoFirmado', pacto });
  retirarPropuestasImposibles(estado, eventos);
}

function cancelar(estado: EstadoPartida, yo: JugadorId, pacto: Pacto, eventos: Evento[]): void {
  pacto.canceladoPor = yo;
  // El aviso acorta el pacto, nunca lo alarga.
  pacto.hastaRonda = Math.min(pacto.hastaRonda, estado.ronda + REGLAS.rondasAviso);
  eventos.push({ tipo: 'pactoCancelado', pacto, por: yo });
}

function traicionar(estado: EstadoPartida, yo: JugadorId, pacto: Pacto, eventos: Evento[]): void {
  estado.pactos = estado.pactos.filter((p) => p !== pacto);
  for (const territorio of territoriosDe(estado, yo)) {
    territorio.lealtad = limitarLealtad(territorio.lealtad - REGLAS.lealtadPerdidaPorTraicion);
  }
  jugadorDe(estado, yo).sinPactosHastaRonda = estado.ronda + REGLAS.rondasSinPactosPorTraicion;
  eventos.push({ tipo: 'pactoTraicionado', pacto, por: yo });
  retirarPropuestasImposibles(estado, eventos);
}

export function aplicarDiplomacia(
  estadoActual: EstadoPartida,
  jugadorId: JugadorId,
  operacion: OperacionDiplomatica,
): ResultadoMotor {
  const rechazo = validarDiplomacia(estadoActual, jugadorId, operacion);
  if (rechazo) return { ok: false, error: rechazo };

  const estado = clonarEstado(estadoActual);
  const eventos: Evento[] = [];
  switch (operacion.tipo) {
    case 'proponer':
      proponer(estado, jugadorId, operacion, eventos);
      break;
    case 'responder': {
      const propuesta = propuestaRecibida(estado, jugadorId, operacion.propuestaId);
      if (propuesta) responder(estado, propuesta, operacion.aceptar, eventos);
      break;
    }
    case 'cancelar':
    case 'traicionar': {
      const pacto = pactoPropio(estado, jugadorId, operacion.pactoId);
      if (pacto) {
        const aplicar = operacion.tipo === 'cancelar' ? cancelar : traicionar;
        aplicar(estado, jugadorId, pacto, eventos);
      }
      break;
    }
  }
  return { ok: true, estado, eventos };
}

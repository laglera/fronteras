import {
  BALANCE,
  REPARTOS,
  TERRITORIO_IDS,
  segunJugadores,
  type EstadoPartida,
  type Evento,
  type Exito,
  type Jugador,
  type OpcionesPartida,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';
import { azarDeTexto, barajar } from './azar';
import { iniciarTurno } from './turno';

/** Sortea uno de los repartos comprobados, sin repetir el anterior. */
function sortearReparto(cuantos: 2 | 4, semilla: number, anterior: number | undefined): number {
  const posibles = REPARTOS[cuantos].map((_, i) => i).filter((i) => i !== anterior);
  const elegido = posibles[Math.floor(azarDeTexto(`${semilla}|reparto`) * posibles.length)];
  if (elegido === undefined) throw new Error('No hay repartos para empezar la partida.');
  return elegido;
}

export function crearPartida(opciones: OpcionesPartida): Exito {
  const cuantos = opciones.participantes.length;
  if (cuantos !== 2 && cuantos !== 4) {
    throw new RangeError('Una partida necesita 2 o 4 jugadores.');
  }
  const reparto = sortearReparto(cuantos, opciones.semilla >>> 0, opciones.repartoAnterior);
  return crearPartidaCon(reparto, opciones);
}

/** Como `crearPartida`, pero con el reparto a elección, para poder comprobarlos uno a uno. */
export function crearPartidaCon(
  reparto: number,
  { semilla: recibida, participantes }: OpcionesPartida,
): Exito {
  if (new Set(participantes.map((p) => p.id)).size !== participantes.length) {
    throw new Error('Hay participantes con el mismo identificador.');
  }

  const semilla = recibida >>> 0;
  const cuantos = segunJugadores(participantes.length);
  const elegido = REPARTOS[cuantos][reparto];
  if (!elegido) throw new RangeError(`No existe el reparto ${reparto}.`);
  /** La zona de cada asiento. Otro sorteo, para que no dependa de quién juega primero. */
  const zonas = barajar(
    participantes.map((_, i) => i),
    Math.floor(azarDeTexto(`${semilla}|zonas`) * 2 ** 32),
  );
  const elegidos = participantes.map((p) => p.color);
  const libres = participantes.map((_, i) => i).filter((i) => !elegidos.includes(i));
  const jugadores = barajar(participantes, semilla).map(
    ({ id, apodo, esBot, color }, asiento): Jugador => ({
      id,
      apodo,
      esBot,
      asiento,
      color: color ?? libres.shift() ?? asiento,
      salida: {
        turno: BALANCE.inicio.extraPrimerTurno[cuantos][asiento] ?? 0,
        zona: elegido.extra[zonas[asiento] ?? 0] ?? 0,
      },
      tropasNuevas: 0,
      eliminado: false,
      turnosTerminados: 0,
      sinPactosHastaRonda: null,
    }),
  );
  const primero = jugadores[0] as Jugador;

  const crearTerritorio = (id: TerritorioId): Territorio => {
    const zona = Number(elegido.zonas[TERRITORIO_IDS.indexOf(id)]);
    const dueno = jugadores.find(({ asiento }) => zonas[asiento] === zona) ?? primero;
    return { id, dueno: dueno.id, tropas: BALANCE.inicio.tropas[cuantos], agotadas: 0 };
  };

  const estado: EstadoPartida = {
    fase: 'enCurso',
    ronda: 1,
    turno: { jugadorId: primero.id, numero: 1 },
    jugadores,
    territorios: Object.fromEntries(
      TERRITORIO_IDS.map((id) => [id, crearTerritorio(id)]),
    ) as EstadoPartida['territorios'],
    pactos: [],
    resultado: null,
    semilla,
    reparto,
    propuestas: [],
    siguienteId: 1,
  };
  const eventos: Evento[] = [{ tipo: 'partidaIniciada', orden: jugadores.map((j) => j.id) }];
  iniciarTurno(estado, eventos);
  return { ok: true, estado, eventos };
}

import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  POSICIONES_INICIALES,
  TERRITORIO_IDS,
  type Cuadrante,
  type EstadoPartida,
  type Evento,
  type Exito,
  type Jugador,
  type OpcionesPartida,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';
import { barajar } from './azar';
import { extraPrimerTurno, iniciarTurno } from './turno';

function cuadrantesPara(numJugadores: number): readonly Cuadrante[] {
  if (numJugadores === 2 || numJugadores === 4) {
    return CUADRANTES_POR_JUGADORES[numJugadores];
  }
  throw new RangeError('Una partida necesita 2 o 4 jugadores.');
}

function crearTerritorio(
  id: TerritorioId,
  jugadores: readonly Jugador[],
  cuadrantes: readonly Cuadrante[],
): Territorio {
  const { cuadrante, posicion, terreno } = MAPA[id];
  const { propio, extraNeutral } = BALANCE.inicio;
  const inicial = POSICIONES_INICIALES.includes(posicion);
  const dueno = inicial ? jugadores[cuadrantes.indexOf(cuadrante)] : undefined;
  return {
    id,
    dueno: dueno?.id ?? null,
    tropas: dueno ? propio : terreno + extraNeutral[jugadores.length === 2 ? 2 : 4],
    agotadas: 0,
  };
}

export function crearPartida(opciones: OpcionesPartida): Exito {
  return crearPartidaEn(cuadrantesPara(opciones.participantes.length), opciones);
}

/**
 * Como `crearPartida`, pero con el cuadrante de cada asiento a elección. Permite al simulador
 * distinguir la ventaja de jugar antes de la de empezar en un sitio del mapa.
 */
export function crearPartidaEn(
  cuadrantes: readonly Cuadrante[],
  { semilla: recibida, participantes }: OpcionesPartida,
): Exito {
  if (new Set(participantes.map((p) => p.id)).size !== participantes.length) {
    throw new Error('Hay participantes con el mismo identificador.');
  }

  const semilla = recibida >>> 0;
  const jugadores = barajar(participantes, semilla).map(({ id, apodo, esBot }, asiento): Jugador => ({
    id,
    apodo,
    esBot,
    asiento,
    tropasNuevas: 0,
    eliminado: false,
    turnosTerminados: 0,
    sinPactosHastaRonda: null,
  }));
  const primero = jugadores[0] as Jugador;

  const estado: EstadoPartida = {
    fase: 'enCurso',
    ronda: 1,
    turno: { jugadorId: primero.id, numero: 1 },
    jugadores,
    territorios: Object.fromEntries(
      TERRITORIO_IDS.map((id) => [id, crearTerritorio(id, jugadores, cuadrantes)]),
    ) as EstadoPartida['territorios'],
    pactos: [],
    resultado: null,
    semilla,
    propuestas: [],
    siguienteId: 1,
  };
  const eventos: Evento[] = [{ tipo: 'partidaIniciada', orden: jugadores.map((j) => j.id) }];
  iniciarTurno(estado, eventos, extraPrimerTurno(estado, primero.asiento));
  return { ok: true, estado, eventos };
}

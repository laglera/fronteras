import {
  CUADRANTES,
  MAPA,
  TERRITORIO_IDS,
  type Accion,
  type EstadoPartida,
  type Evento,
  type Exito,
  type Jugador,
  type JugadorId,
  type ParticipanteInicial,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';
import { motor } from '../src/index';

export function participantes(cuantos: number): ParticipanteInicial[] {
  return Array.from({ length: cuantos }, (_, i) => ({
    id: `j${i + 1}`,
    apodo: `Jugador ${i + 1}`,
    esBot: false,
  }));
}

export function nueva(cuantos = 4, semilla = 7): EstadoPartida {
  return motor.crearPartida({ semilla, participantes: participantes(cuantos) }).estado;
}

type Cambios = Partial<Record<TerritorioId, Partial<Territorio>>>;

/** Copia del estado con territorios cambiados. */
export function con(estado: EstadoPartida, cambios: Cambios): EstadoPartida {
  const copia = structuredClone(estado);
  for (const [id, cambio] of Object.entries(cambios)) {
    Object.assign(copia.territorios[id as TerritorioId], cambio);
  }
  return copia;
}

export function conJugador(
  estado: EstadoPartida,
  asiento: number,
  cambio: Partial<Jugador>,
): EstadoPartida {
  const copia = structuredClone(estado);
  Object.assign(copia.jugadores[asiento]!, cambio);
  return copia;
}

/**
 * Mapa neutral salvo los territorios de cada asiento; el primero es la capital. Los asientos que no
 * se indican están eliminados.
 */
export function reparto(cuantos: number, duenos: TerritorioId[][]): EstadoPartida {
  const estado = nueva(cuantos);
  for (const id of TERRITORIO_IDS) {
    Object.assign(estado.territorios[id], {
      dueno: null,
      tropas: 5,
      agotadas: 0,
      poblacion: MAPA[id].poblacionInicial,
      lealtad: 80,
    });
  }
  estado.jugadores.forEach((jugador, asiento) => {
    const ids = duenos[asiento] ?? [];
    jugador.capital = ids[0] ?? null;
    jugador.eliminado = ids.length === 0;
    for (const id of ids) estado.territorios[id].dueno = jugador.id;
  });
  return estado;
}

export const idDe = (estado: EstadoPartida, asiento: number): JugadorId =>
  estado.jugadores[asiento]!.id;

/** Aplica una acción de quien tiene el turno y exige que sea válida. */
export function hacer(estado: EstadoPartida, accion: Accion): Exito {
  const resultado = motor.aplicarAccion(estado, estado.turno.jugadorId, accion);
  if (!resultado.ok) throw new Error(resultado.error.mensaje);
  return resultado;
}

export const terminar = (estado: EstadoPartida): Exito => hacer(estado, { tipo: 'terminarTurno' });

/** Código del error al intentar una acción con el jugador en turno, o null si es válida. */
export function codigo(estado: EstadoPartida, accion: Accion): string | null {
  const resultado = motor.aplicarAccion(estado, estado.turno.jugadorId, accion);
  return resultado.ok ? null : resultado.error.codigo;
}

export const tipos = (eventos: readonly Evento[]) => eventos.map((e) => e.tipo);

export function evento<T extends Evento['tipo']>(
  eventos: readonly Evento[],
  tipo: T,
): Extract<Evento, { tipo: T }> | undefined {
  return eventos.find((e): e is Extract<Evento, { tipo: T }> => e.tipo === tipo);
}

/** El mismo territorio con el mapa reflejado; `reflejo` va de 1 a 3 (este-oeste, norte-sur, ambos). */
export function reflejar(id: TerritorioId, reflejo: number): TerritorioId {
  const { cuadrante, posicion } = MAPA[id];
  return `${CUADRANTES[CUADRANTES.indexOf(cuadrante) ^ reflejo]!}-${posicion}`;
}

/** Copia del estado con todo el mapa reflejado. */
export function reflejarEstado(estado: EstadoPartida, reflejo: number): EstadoPartida {
  const copia = structuredClone(estado);
  for (const id of TERRITORIO_IDS) {
    const destino = reflejar(id, reflejo);
    copia.territorios[destino] = { ...estado.territorios[id], id: destino };
  }
  for (const jugador of copia.jugadores) {
    if (jugador.capital) jugador.capital = reflejar(jugador.capital, reflejo);
  }
  return copia;
}

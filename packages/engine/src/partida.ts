import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  POSICION_CAPITAL,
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
import { guarnicion } from './tablero';
import { iniciarTurno } from './turno';

function cuadrantesPara(numJugadores: number): readonly Cuadrante[] {
  if (numJugadores === 2 || numJugadores === 3 || numJugadores === 4) {
    return CUADRANTES_POR_JUGADORES[numJugadores];
  }
  const { minJugadores, maxJugadores } = BALANCE.partida;
  throw new RangeError(`Una partida necesita de ${minJugadores} a ${maxJugadores} jugadores.`);
}

function crearTerritorio(id: TerritorioId, jugadores: readonly Jugador[]): Territorio {
  const { cuadrante, posicion, poblacionInicial: poblacion } = MAPA[id];
  const { inicio } = BALANCE;
  const comun = { id, poblacion, agotadas: 0, fortificacion: 0, reclutadasEsteTurno: 0 };
  const asiento = cuadrantesPara(jugadores.length).indexOf(cuadrante);
  const dueno = jugadores[asiento];

  if (!dueno || !POSICIONES_INICIALES.includes(posicion)) {
    return {
      ...comun,
      dueno: null,
      tropas: guarnicion({ poblacion }) + inicio.extraTropasNeutral,
      lealtad: inicio.lealtadNeutral,
    };
  }
  let tropas: number = inicio.tropasTerritorio;
  if (posicion === POSICION_CAPITAL) {
    tropas = inicio.tropasCapital;
    if (jugadores.length === 2 && asiento === 1) tropas += inicio.extraCapitalSegundoDeDos;
  }
  return { ...comun, dueno: dueno.id, tropas, lealtad: inicio.lealtad };
}

export function crearPartida({ semilla: recibida, participantes }: OpcionesPartida): Exito {
  const cuadrantes = cuadrantesPara(participantes.length);
  if (new Set(participantes.map((p) => p.id)).size !== participantes.length) {
    throw new Error('Hay participantes con el mismo identificador.');
  }

  const semilla = recibida >>> 0;
  const sorteo = barajar(participantes, semilla);
  const jugadores = sorteo.lista.map(({ id, apodo, esBot }, asiento): Jugador => ({
    id,
    apodo,
    esBot,
    asiento,
    capital: `${cuadrantes[asiento] as Cuadrante}-${POSICION_CAPITAL}`,
    oro: BALANCE.inicio.oro,
    comida: BALANCE.inicio.comida,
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
      TERRITORIO_IDS.map((id) => [id, crearTerritorio(id, jugadores)]),
    ) as EstadoPartida['territorios'],
    pactos: [],
    resultado: null,
    semilla,
    azar: sorteo.azar,
    propuestas: [],
    siguienteId: 1,
  };
  const eventos: Evento[] = [{ tipo: 'partidaIniciada', orden: jugadores.map((j) => j.id) }];
  iniciarTurno(estado, eventos);
  return { ok: true, estado, eventos };
}

import {
  BALANCE,
  MAPA,
  estaEnJuego,
  sonVecinos,
  vecinosEnJuego,
  type Accion,
  type CodigoMotor,
  type ErrorMotor,
  type JugadorId,
  type OpcionesTerritorio,
  type Tablero,
  type TerritorioId,
} from '@fronteras/shared';
import { bloqueoPorPacto } from './pactos';
import { tieneSuministro } from './suministro';
import { buscarJugador, jugadorDe, tropasDisponibles } from './tablero';

/*
 * Única validación de las acciones. La usan el motor al aplicarlas, la vista previa, el bot y
 * las opciones que ve la interfaz, así que nunca se contradicen.
 */

function error(codigo: CodigoMotor, mensaje: string): ErrorMotor {
  return { codigo, mensaje };
}

const nombre = (id: TerritorioId) => MAPA[id].nombre;
const cuantasTropas = (n: number) => (n === 1 ? '1 tropa' : `${n} tropas`);

/** ¿Puede actuar este jugador ahora? */
function errorDeTurno(tablero: Tablero, jugadorId: JugadorId): ErrorMotor | null {
  if (tablero.fase === 'terminada') {
    return error('partidaTerminada', 'La partida ya ha terminado.');
  }
  const jugador = buscarJugador(tablero, jugadorId);
  if (!jugador) return error('jugadorDesconocido', 'No estás en esta partida.');
  if (jugador.eliminado) {
    return error('jugadorEliminado', 'Te has quedado sin territorios y ya no puedes actuar.');
  }
  if (tablero.turno.jugadorId !== jugadorId) return error('noEsTuTurno', 'No es tu turno.');
  return null;
}

function errorDeDueno(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
): ErrorMotor | null {
  return tablero.territorios[territorio].dueno === jugadorId
    ? null
    : error('territorioAjeno', `${nombre(territorio)} no es tuyo.`);
}

function errorDeCantidad(tropas: number): ErrorMotor | null {
  return Number.isSafeInteger(tropas) && tropas >= 1
    ? null
    : error('cantidadInvalida', 'Elige al menos 1 tropa, sin decimales.');
}

function errorDeOro(tablero: Tablero, jugadorId: JugadorId, coste: number): ErrorMotor | null {
  const { oro } = jugadorDe(tablero, jugadorId);
  return oro >= coste
    ? null
    : error('oroInsuficiente', `Necesitas ${coste} de oro y tienes ${oro}.`);
}

function errorDeReclutar(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
  tropas: number,
): ErrorMotor | null {
  const previo = errorDeDueno(tablero, jugadorId, territorio) ?? errorDeCantidad(tropas);
  if (previo) return previo;
  if (!tieneSuministro(tablero, jugadorId, territorio)) {
    return error(
      'sinSuministro',
      `${nombre(territorio)} no tiene suministro: no está conectado con tu capital.`,
    );
  }

  const { poblacion, reclutadasEsteTurno } = tablero.territorios[territorio];
  const maximoPorTurno = Math.floor(poblacion / BALANCE.reclutar.divisorMaximo);
  const sinPoblacion = error(
    'poblacionInsuficiente',
    `${nombre(territorio)} no tiene población suficiente para reclutar tantas tropas.`,
  );
  if (maximoPorTurno === 0) return sinPoblacion;
  if (reclutadasEsteTurno + tropas > maximoPorTurno) {
    const quedan = Math.max(0, maximoPorTurno - reclutadasEsteTurno);
    return error(
      'limiteReclutamiento',
      quedan === 0
        ? `${nombre(territorio)} no puede reclutar más en este turno.`
        : `${nombre(territorio)} solo puede reclutar ${cuantasTropas(quedan)} más en este turno.`,
    );
  }
  if (poblacion - poblacionGastada(tropas) < BALANCE.reclutar.poblacionMinima) return sinPoblacion;
  return errorDeOro(tablero, jugadorId, tropas * BALANCE.reclutar.oroPorTropa);
}

/** Población que cuesta una compra. */
export function poblacionGastada(tropas: number): number {
  return Math.ceil(tropas / BALANCE.reclutar.divisorPoblacion);
}

function errorDeFortificar(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
): ErrorMotor | null {
  const previo = errorDeDueno(tablero, jugadorId, territorio);
  if (previo) return previo;
  if (tablero.territorios[territorio].fortificacion >= BALANCE.fortificar.nivelMaximo) {
    return error('fortificacionMaxima', `${nombre(territorio)} ya tiene la fortificación máxima.`);
  }
  return errorDeOro(tablero, jugadorId, BALANCE.fortificar.oroPorNivel);
}

function errorDeTropas(tablero: Tablero, origen: TerritorioId, tropas: number): ErrorMotor | null {
  const territorio = tablero.territorios[origen];
  const disponibles = tropasDisponibles(territorio);
  if (tropas <= disponibles) return null;
  const minimo = BALANCE.combate.tropasMinimasEnOrigen;
  const explicacion =
    territorio.agotadas > 0
      ? `Siempre debe quedarse al menos ${minimo} y las agotadas descansan hasta tu próximo turno.`
      : `Siempre debe quedarse al menos ${minimo}.`;
  return error(
    'tropasInsuficientes',
    disponibles === 0
      ? `En ${nombre(origen)} no hay tropas disponibles. ${explicacion}`
      : `Desde ${nombre(origen)} puedes enviar como máximo ${cuantasTropas(disponibles)}. ${explicacion}`,
  );
}

function errorDeVecinos(
  tablero: Tablero,
  origen: TerritorioId,
  destino: TerritorioId,
): ErrorMotor | null {
  if (!estaEnJuego(tablero.jugadores.length, destino)) {
    return error('territorioCerrado', `${nombre(destino)} está fuera de juego en esta partida.`);
  }
  return sonVecinos(origen, destino)
    ? null
    : error('noSonVecinos', `${nombre(origen)} y ${nombre(destino)} no son vecinos.`);
}

function errorDeMover(
  tablero: Tablero,
  jugadorId: JugadorId,
  origen: TerritorioId,
  destino: TerritorioId,
  tropas: number,
): ErrorMotor | null {
  return (
    errorDeDueno(tablero, jugadorId, origen) ??
    errorDeCantidad(tropas) ??
    errorDeVecinos(tablero, origen, destino) ??
    errorDeDueno(tablero, jugadorId, destino) ??
    errorDeTropas(tablero, origen, tropas)
  );
}

function errorDePrimeraRonda(tablero: Tablero, jugadorId: JugadorId): ErrorMotor | null {
  const prohibido =
    tablero.jugadores.length === 2 &&
    jugadorDe(tablero, jugadorId).asiento === 0 &&
    tablero.ronda <= BALANCE.inicio.rondasSinAtaquePrimeroDeDos;
  return prohibido
    ? error(
        'ataqueProhibidoPrimeraRonda',
        'Con 2 jugadores, quien empieza no puede atacar en la primera ronda.',
      )
    : null;
}

function errorDeAtacar(
  tablero: Tablero,
  jugadorId: JugadorId,
  origen: TerritorioId,
  destino: TerritorioId,
  tropas: number,
): ErrorMotor | null {
  const previo =
    errorDeDueno(tablero, jugadorId, origen) ??
    errorDeCantidad(tropas) ??
    errorDePrimeraRonda(tablero, jugadorId) ??
    errorDeVecinos(tablero, origen, destino);
  if (previo) return previo;
  const { dueno } = tablero.territorios[destino];
  if (dueno === jugadorId) {
    return error('territorioPropio', `${nombre(destino)} ya es tuyo.`);
  }
  return bloqueoPorPacto(tablero, jugadorId, dueno) ?? errorDeTropas(tablero, origen, tropas);
}

/** Motivo por el que la acción no es válida, o null si se puede aplicar. */
export function validarAccion(
  tablero: Tablero,
  jugadorId: JugadorId,
  accion: Accion,
): ErrorMotor | null {
  const previo = errorDeTurno(tablero, jugadorId);
  if (previo) return previo;
  switch (accion.tipo) {
    case 'reclutar':
      return errorDeReclutar(tablero, jugadorId, accion.territorio, accion.tropas);
    case 'fortificar':
      return errorDeFortificar(tablero, jugadorId, accion.territorio);
    case 'mover':
      return errorDeMover(tablero, jugadorId, accion.origen, accion.destino, accion.tropas);
    case 'atacar':
      return errorDeAtacar(tablero, jugadorId, accion.origen, accion.destino, accion.tropas);
    case 'terminarTurno':
      return null;
  }
}

export function opcionesTerritorio(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
): OpcionesTerritorio {
  const validar = (accion: Accion) => validarAccion(tablero, jugadorId, accion);
  const disponibles = tropasDisponibles(tablero.territorios[territorio]);
  const general = errorDeTurno(tablero, jugadorId) ?? errorDeDueno(tablero, jugadorId, territorio);

  const reclutar = (tropas: number) => validar({ tipo: 'reclutar', territorio, tropas });
  let maximoReclutar = 0;
  while (reclutar(maximoReclutar + 1) === null) maximoReclutar++;

  const esPropio = tablero.territorios[territorio].dueno === jugadorId;
  const propios: TerritorioId[] = [];
  const ajenos: TerritorioId[] = [];
  for (const vecino of esPropio ? vecinosEnJuego(tablero.jugadores.length, territorio) : []) {
    (tablero.territorios[vecino].dueno === jugadorId ? propios : ajenos).push(vecino);
  }

  const motivoMover =
    general ??
    (propios.length === 0
      ? error('noSonVecinos', `${nombre(territorio)} no tiene al lado otro territorio tuyo.`)
      : errorDeTropas(tablero, territorio, 1));

  const destinosAtacar = ajenos.map((destino) => ({
    territorio: destino,
    motivo: validar({ tipo: 'atacar', origen: territorio, destino, tropas: 1 }),
  }));
  const motivoAtacar =
    general ??
    errorDePrimeraRonda(tablero, jugadorId) ??
    (ajenos.length === 0
      ? error('noSonVecinos', `${nombre(territorio)} no tiene al lado a quién atacar.`)
      : errorDeTropas(tablero, territorio, 1));

  return {
    reclutar: { maximo: maximoReclutar, motivo: reclutar(1) },
    fortificar: {
      coste: BALANCE.fortificar.oroPorNivel,
      motivo: validar({ tipo: 'fortificar', territorio }),
    },
    mover: {
      maximo: motivoMover ? 0 : disponibles,
      destinos: motivoMover ? [] : propios,
      motivo: motivoMover,
    },
    atacar: {
      maximo: motivoAtacar ? 0 : disponibles,
      destinos: destinosAtacar,
      motivo: motivoAtacar,
    },
  };
}

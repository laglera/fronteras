import {
  BALANCE,
  MAPA,
  VECINOS,
  sonVecinos,
  type Accion,
  type ErrorMotor,
  type JugadorId,
  type OpcionesTerritorio,
  type Tablero,
  type TerritorioId,
} from '@fronteras/shared';
import { error, errorDeParticipante } from './errores';
import { bloqueoPorPacto } from './pactos';
import { coste, jugadorDe, tropasDisponibles } from './tablero';

/*
 * Única validación de las acciones. La usan el motor al aplicarlas, el bot y las opciones
 * que ve la interfaz, así que nunca se contradicen.
 */

const nombre = (id: TerritorioId) => MAPA[id].nombre;
const cuantasTropas = (n: number) => (n === 1 ? '1 tropa' : `${n} tropas`);
const cuantasNuevas = (n: number) => (n === 1 ? '1 tropa nueva' : `${n} tropas nuevas`);

/** ¿Puede actuar este jugador ahora? */
function errorDeTurno(tablero: Tablero, jugadorId: JugadorId): ErrorMotor | null {
  const previo = errorDeParticipante(tablero, jugadorId);
  if (previo) return previo;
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

function errorDeReforzar(
  tablero: Tablero,
  jugadorId: JugadorId,
  territorio: TerritorioId,
  tropas: number,
): ErrorMotor | null {
  const previo = errorDeDueno(tablero, jugadorId, territorio) ?? errorDeCantidad(tropas);
  if (previo) return previo;
  const { tropasNuevas } = jugadorDe(tablero, jugadorId);
  if (tropas <= tropasNuevas) return null;
  return error(
    'sinTropasNuevas',
    tropasNuevas === 0
      ? 'Ya has usado todas las tropas nuevas de este turno.'
      : `Solo te ${tropasNuevas === 1 ? 'queda' : 'quedan'} ${cuantasNuevas(tropasNuevas)}.`,
  );
}

function errorDeTropas(tablero: Tablero, origen: TerritorioId, tropas: number): ErrorMotor | null {
  const territorio = tablero.territorios[origen];
  const disponibles = tropasDisponibles(territorio);
  if (tropas <= disponibles) return null;
  const { guarnicion } = BALANCE.partida;
  const motivo =
    territorio.agotadas > 0 && territorio.tropas > guarnicion
      ? 'Las que ya se han movido o han atacado descansan hasta tu próximo turno.'
      : `En cada territorio se quedan siempre ${cuantasTropas(guarnicion)}.`;
  return error(
    'tropasInsuficientes',
    disponibles === 0
      ? `En ${nombre(origen)} no hay tropas libres. ${motivo}`
      : `Desde ${nombre(origen)} puedes enviar como máximo ${cuantasTropas(disponibles)}. ${motivo}`,
  );
}

function errorDeVecinos(origen: TerritorioId, destino: TerritorioId): ErrorMotor | null {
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
    errorDeVecinos(origen, destino) ??
    errorDeDueno(tablero, jugadorId, destino) ??
    errorDeTropas(tablero, origen, tropas)
  );
}

/** En las primeras rondas nadie ataca. */
export function errorDeRonda({ ronda }: Tablero): ErrorMotor | null {
  return ronda <= BALANCE.partida.rondasSinAtaques
    ? error('rondaSinAtaques', 'En la primera ronda no se puede atacar.')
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
    errorDeVecinos(origen, destino);
  if (previo) return previo;
  const { dueno } = tablero.territorios[destino];
  if (dueno === jugadorId) {
    return error('territorioPropio', `${nombre(destino)} ya es tuyo.`);
  }
  const bloqueo = errorDeRonda(tablero) ?? bloqueoPorPacto(tablero, jugadorId, dueno);
  if (bloqueo) return bloqueo;
  const necesarias = coste(tablero, destino);
  if (tropas < necesarias) {
    return error(
      'tropasInsuficientes',
      `Conquistar ${nombre(destino)} cuesta ${cuantasTropas(necesarias)}.`,
    );
  }
  return errorDeTropas(tablero, origen, tropas);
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
    case 'reforzar':
      return errorDeReforzar(tablero, jugadorId, accion.territorio, accion.tropas);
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
  const motivoReforzar = validar({ tipo: 'reforzar', territorio, tropas: 1 });

  const esPropio = tablero.territorios[territorio].dueno === jugadorId;
  const propios: TerritorioId[] = [];
  const ajenos: TerritorioId[] = [];
  for (const vecino of esPropio ? VECINOS[territorio] : []) {
    (tablero.territorios[vecino].dueno === jugadorId ? propios : ajenos).push(vecino);
  }

  const motivoMover =
    general ??
    (propios.length === 0
      ? error('noSonVecinos', `${nombre(territorio)} no tiene al lado otro territorio tuyo.`)
      : errorDeTropas(tablero, territorio, 1));

  const destinosAtacar = ajenos.map((destino) => {
    const tropas = coste(tablero, destino);
    return {
      territorio: destino,
      coste: tropas,
      motivo: validar({ tipo: 'atacar', origen: territorio, destino, tropas }),
    };
  });
  const motivoAtacar =
    general ??
    (ajenos.length === 0
      ? error('noSonVecinos', `${nombre(territorio)} no tiene al lado a quién atacar.`)
      : (errorDeRonda(tablero) ?? errorDeTropas(tablero, territorio, 1)));

  return {
    reforzar: {
      maximo: motivoReforzar ? 0 : jugadorDe(tablero, jugadorId).tropasNuevas,
      motivo: motivoReforzar,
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

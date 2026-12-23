import {
  BALANCE,
  CONTINENTE_DE,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  type Accion,
  type Territorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { azarDeTexto } from './azar';
import { bloqueoPorPacto } from './pactos';
import { coste, faltanPara, jugadorDe, tropasDisponibles } from './tablero';
import { validarAccion } from './validacion';

/** La semilla hace que el bot no juegue igual dos partidas con el mismo reparto. */
export type VistaBot = VistaPartida & { semilla: number };

/** Cuánto pueden variar las preferencias del bot entre opciones parecidas. */
const VARIACION = 0.6;
/** Cuánto prefiere los territorios de quien va en cabeza, para que no se escape. */
const VALOR_CABEZA = 1.5;

/*
 * El bot no guarda memoria: cada llamada mira la vista y elige la primera de estas opciones que
 * tenga sentido. Reforzar gasta las tropas nuevas y mover o atacar agota las demás, así que siempre
 * acaba terminando el turno.
 */
export function elegirAccionBot(publica: VistaPartida, semilla: number): Accion {
  const vista: VistaBot = { ...publica, semilla };
  const accion = conquistar(vista) ?? prepararse(vista) ?? acercarAlFrente(vista);
  // Red de seguridad: ante cualquier descuido, termina el turno.
  return accion && validarAccion(vista, vista.yo, accion) === null
    ? accion
    : { tipo: 'terminarTurno' };
}

/**
 * Los territorios del bot, en un orden que cambia cada turno. Con un orden fijo, los empates
 * favorecerían siempre a los mismos sitios del mapa.
 */
export function misTerritorios(vista: VistaBot): Territorio[] {
  const orden = (id: TerritorioId) => azarDeTexto(`${vista.semilla}|${vista.yo}|${vista.turno.numero}|${id}`);
  return TERRITORIO_IDS.map((id) => vista.territorios[id])
    .filter((t) => t.dueno === vista.yo)
    .map((territorio) => ({ territorio, orden: orden(territorio.id) }))
    .sort((a, b) => a.orden - b.orden)
    .map(({ territorio }) => territorio);
}

export const vecinosAjenos = (vista: VistaBot, id: TerritorioId) =>
  VECINOS[id].filter((v) => vista.territorios[v].dueno !== vista.yo);

/**
 * Vecinos que interesan al bot desde cada territorio: los que puede atacar sin romper una alianza.
 * Si solo le quedan aliados alrededor, se prepara junto a ellos para cuando termine.
 */
function buscarFrente(vista: VistaBot): Map<TerritorioId, TerritorioId[]> {
  const conObjetivos = (sirve: (id: TerritorioId) => boolean) =>
    new Map(
      misTerritorios(vista)
        .map(({ id }) => [id, vecinosAjenos(vista, id).filter(sirve)] as const)
        .filter(([, objetivos]) => objetivos.length > 0),
    );
  const sinAliados = conObjetivos((id) => sePuedeAtacar(vista, id));
  return sinAliados.size > 0 ? sinAliados : conObjetivos(() => true);
}

const sePuedeAtacar = (vista: VistaBot, id: TerritorioId) =>
  bloqueoPorPacto(vista, vista.yo, vista.territorios[id].dueno) === null;

/** Resumen de la partida que cambia con cada turno y con cada conquista. */
export function situacion(vista: VistaBot): string {
  const jugadores = vista.jugadores.map((j) => `${j.id}:${j.numTerritorios}:${j.numTropas}`);
  return `${vista.semilla}|${vista.yo}|${vista.turno.numero}|${jugadores.join()}`;
}

/** Factor entre `1 − VARIACION` y `1 + VARIACION` que depende solo de la vista y de la semilla. */
function preferencia(vista: VistaBot, origen: TerritorioId, destino: TerritorioId): number {
  const camino = `${origen}|${destino}`;
  return 1 + VARIACION * (2 * azarDeTexto(`${situacion(vista)}|${camino}`) - 1);
}

/** El elemento con más puntos. Los empates se quedan con el primero. */
function mejor<T>(candidatos: readonly { puntos: number; valor: T }[]): T | null {
  let elegido: { puntos: number; valor: T } | null = null;
  for (const candidato of candidatos) {
    if (!elegido || candidato.puntos > elegido.puntos) elegido = candidato;
  }
  return elegido ? elegido.valor : null;
}

/** Cuánto vale tener un territorio: por sí mismo, para ganar, y por las tropas que da cada turno. */
function valorPropio(vista: VistaBot, id: TerritorioId): number {
  const continente = CONTINENTE_DE[id];
  const faltan = faltanPara(vista, vista.yo, continente).filter((t) => t !== id).length;
  // Una tropa por turno vale lo que el terreno que la da. Un continente a medias aún no da nada.
  const tropas = BALANCE.continentes[continente] / (1 + faltan) ** 2;
  return 1 + MAPA[id].terreno + BALANCE.turno.terrenoPorTropa * tropas;
}

/** Quitárselo a otro vale además lo que deja de darle, si así le rompe un continente. */
function valorDe(vista: VistaBot, id: TerritorioId): number {
  const dueno = vista.jugadores.find((j) => j.id === vista.territorios[id].dueno);
  const continente = CONTINENTE_DE[id];
  const roto = dueno?.continentes.includes(continente) ? BALANCE.continentes[continente] : 0;
  const enCabeza =
    dueno !== undefined && vista.jugadores.every((j) => j.numTerritorios <= dueno.numTerritorios);
  return (
    (valorPropio(vista, id) + BALANCE.turno.terrenoPorTropa * roto) *
    (enCabeza ? VALOR_CABEZA : 1)
  );
}

/** Todo lo que se podría conquistar alguna vez y las tropas que faltan en el origen para hacerlo. */
function objetivos(vista: VistaBot) {
  return misTerritorios(vista).flatMap((territorio) => {
    const origen = territorio.id;
    const libres = tropasDisponibles(territorio);
    return vecinosAjenos(vista, origen)
      .filter((destino) => sePuedeAtacar(vista, destino))
      .map((destino) => {
        const necesarias = coste(vista, destino);
        const puntos =
          (preferencia(vista, origen, destino) * valorDe(vista, destino)) / necesarias;
        return { origen, destino, libres, necesarias, puntos };
      });
  });
}

/** Ataca donde mejor le salga. Si le faltan tropas y le quedan nuevas, antes refuerza el origen. */
function conquistar(vista: VistaBot): Accion | null {
  const { tropasNuevas } = jugadorDe(vista, vista.yo);
  const elegido = mejor(
    objetivos(vista)
      .filter(({ libres, necesarias }) => necesarias <= libres + tropasNuevas)
      .map((objetivo) => ({ puntos: objetivo.puntos, valor: objetivo })),
  );
  if (!elegido) return null;
  const { origen, destino, libres, necesarias } = elegido;
  if (necesarias > libres) {
    return { tipo: 'reforzar', territorio: origen, tropas: necesarias - libres };
  }
  // Si el origen deja de tener enemigos al lado, se adelantan todas las tropas libres.
  const quedaDetras = vecinosAjenos(vista, origen).every((id) => id === destino);
  return { tipo: 'atacar', origen, destino, tropas: quedaDetras ? libres : necesarias };
}

/**
 * Reparte lo que no le da para conquistar: o cubre un territorio que pueden quitarle, o reúne tropas
 * para el siguiente ataque.
 */
function prepararse(vista: VistaBot): Accion | null {
  const { tropasNuevas } = jugadorDe(vista, vista.yo);
  if (tropasNuevas === 0) return null;
  const candidatos = objetivos(vista).map(({ origen, libres, necesarias, destino }) => {
    const faltan = necesarias - libres;
    return {
      puntos: (preferencia(vista, origen, destino) * valorDe(vista, destino)) / faltan,
      valor: { territorio: origen, faltan },
    };
  });
  for (const { id } of misTerritorios(vista)) {
    const rivales = vecinosAjenos(vista, id).map((v) => vista.territorios[v]);
    const amenaza = Math.max(
      0,
      ...rivales
        .filter((t) => t.dueno !== null && sePuedeAtacar(vista, t.id))
        .map((t) => t.tropas - BALANCE.partida.guarnicion),
    );
    const faltan = amenaza - coste(vista, id) + 1;
    if (faltan < 1 || faltan > tropasNuevas) continue;
    candidatos.push({
      puntos: (preferencia(vista, id, id) * valorPropio(vista, id)) / faltan,
      valor: { territorio: id, faltan },
    });
  }
  const elegido = mejor(candidatos);
  const [territorio] = elegido
    ? [elegido.territorio]
    : [...buscarFrente(vista).keys(), ...misTerritorios(vista).map(({ id }) => id)];
  if (!territorio) return null;
  const tropas = Math.min(tropasNuevas, elegido?.faltan ?? tropasNuevas);
  return { tipo: 'reforzar', territorio, tropas };
}

/** Acerca al frente, por territorio propio, las tropas que están lejos de él. */
function acercarAlFrente(vista: VistaBot): Accion | null {
  const distancia = new Map([...buscarFrente(vista).keys()].map((id) => [id, 0]));
  // Un Map se puede ampliar mientras se recorre: hace de cola.
  for (const [id, pasos] of distancia) {
    for (const vecino of VECINOS[id]) {
      if (vista.territorios[vecino].dueno === vista.yo && !distancia.has(vecino)) {
        distancia.set(vecino, pasos + 1);
      }
    }
  }

  for (const territorio of misTerritorios(vista)) {
    const pasos = distancia.get(territorio.id) ?? 0;
    const libres = tropasDisponibles(territorio);
    if (pasos === 0 || libres === 0) continue;
    const destino = VECINOS[territorio.id].find((v) => distancia.get(v) === pasos - 1);
    if (destino) {
      return { tipo: 'mover', origen: territorio.id, destino, tropas: libres };
    }
  }
  return null;
}

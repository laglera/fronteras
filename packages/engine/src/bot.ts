import {
  CUADRANTES,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  type Accion,
  type Cuadrante,
  type Territorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { azarDeTexto } from './azar';
import { condicionesCombate, probabilidadOcupacion, tropasParaOcupacionSegura } from './combate';
import { bloqueoPorPacto } from './pactos';
import { guarnicion, tropasDisponibles } from './tablero';
import { opcionesTerritorio, validarAccion } from './validacion';

/** Probabilidad mínima de ocupar para que el bot ataque. */
const PROBABILIDAD_MINIMA = 0.7;
/** Cuánto prefiere una capital enemiga a otro territorio igual. */
const VALOR_CAPITAL = 1.5;
/** Cuánto pueden variar las preferencias del bot entre opciones parecidas. */
const VARIACION = 0.25;

/*
 * El bot no guarda memoria: cada llamada mira la vista y elige la primera de estas opciones que
 * tenga sentido. Reclutar gasta oro y mover o atacar agota tropas, así que siempre acaba
 * terminando el turno.
 */
export function elegirAccionBot(vista: VistaPartida): Accion {
  const accion =
    reclutarGuarnicion(vista) ??
    atacar(vista) ??
    reclutarEnFrontera(vista) ??
    cubrirGuarnicion(vista) ??
    acercarAlFrente(vista);
  // Red de seguridad: ante cualquier descuido, termina el turno.
  return accion && validarAccion(vista, vista.yo, accion) === null
    ? accion
    : { tipo: 'terminarTurno' };
}

/** Cuadrante de su capital o, si la acaba de perder, el del primer territorio que le quede. */
function cuadranteBase(vista: VistaPartida): Cuadrante {
  const capital = vista.jugadores.find((j) => j.id === vista.yo)?.capital;
  const referencia = capital ?? TERRITORIO_IDS.find((t) => vista.territorios[t].dueno === vista.yo);
  return referencia ? MAPA[referencia].cuadrante : CUADRANTES[0];
}

/**
 * Nombre de un territorio según el bot, que se imagina siempre jugando desde el primer cuadrante.
 * El mapa es igual visto desde cualquiera de los cuatro, y con estos nombres el bot también: si
 * usara los reales en los desempates, jugaría mejor desde unos sitios que desde otros.
 */
function desdeMiSitio(vista: VistaPartida, id: TerritorioId): TerritorioId {
  const { cuadrante, posicion } = MAPA[id];
  // En el índice de un cuadrante, un bit dice si es del este y el otro si es del sur.
  const reflejado = CUADRANTES.indexOf(cuadrante) ^ CUADRANTES.indexOf(cuadranteBase(vista));
  return `${CUADRANTES[reflejado] as Cuadrante}-${posicion}`;
}

/** Los territorios del bot, en el mismo orden relativo juegue desde donde juegue. */
export function misTerritorios(vista: VistaPartida): Territorio[] {
  return TERRITORIO_IDS.map((id) => vista.territorios[desdeMiSitio(vista, id)]).filter(
    (t) => t.dueno === vista.yo,
  );
}

export const vecinosAjenos = (vista: VistaPartida, id: TerritorioId) =>
  VECINOS[id].filter((v) => vista.territorios[v].dueno !== vista.yo);

/**
 * Vecinos que interesan al bot desde cada territorio: los que puede atacar sin romper un pacto. Si
 * solo le quedan socios alrededor, se prepara junto a ellos para cuando terminen los pactos.
 */
function buscarFrente(vista: VistaPartida): Map<TerritorioId, TerritorioId[]> {
  const conObjetivos = (sirve: (id: TerritorioId) => boolean) =>
    new Map(
      misTerritorios(vista)
        .map(({ id }) => [id, vecinosAjenos(vista, id).filter(sirve)] as const)
        .filter(([, objetivos]) => objetivos.length > 0),
    );
  const sinSocios = conObjetivos(
    (id) => bloqueoPorPacto(vista, vista.yo, vista.territorios[id].dueno) === null,
  );
  return sinSocios.size > 0 ? sinSocios : conObjetivos(() => true);
}

/** Tropas que pueden salir sin dejar el territorio por debajo de su guarnición. */
function tropasLibres(territorio: Territorio): number {
  return Math.max(
    0,
    Math.min(tropasDisponibles(territorio), territorio.tropas - guarnicion(territorio)),
  );
}

const faltanTropas = (territorio: Territorio) =>
  Math.max(0, guarnicion(territorio) - territorio.tropas);

/** Resumen de la partida que cambia con cada turno y con cada combate. */
export function situacion(vista: VistaPartida): string {
  const jugadores = vista.jugadores.map((j) => `${j.id}:${j.numTropas}:${j.poblacionTotal}`);
  return `${vista.yo}|${vista.turno.numero}|${jugadores.join()}`;
}

/**
 * Factor entre `1 − VARIACION` y `1 + VARIACION` que depende solo de la vista. Evita que las
 * opciones equivalentes se decidan siempre por el orden del mapa.
 */
function preferencia(vista: VistaPartida, origen: TerritorioId, destino: TerritorioId): number {
  const camino = `${desdeMiSitio(vista, origen)}|${desdeMiSitio(vista, destino)}`;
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

function valorDe(vista: VistaPartida, id: TerritorioId): number {
  const { poblacion } = vista.territorios[id];
  const esCapital = vista.jugadores.some((j) => j.capital === id);
  // La población máxima cuenta lo que el territorio puede llegar a dar.
  return (poblacion + MAPA[id].poblacionMaxima) * (esCapital ? VALOR_CAPITAL : 1);
}

function reclutarGuarnicion(vista: VistaPartida): Accion | null {
  for (const territorio of misTerritorios(vista)) {
    const faltan = faltanTropas(territorio);
    if (faltan === 0) continue;
    const { maximo } = opcionesTerritorio(vista, vista.yo, territorio.id).reclutar;
    if (maximo > 0) {
      return { tipo: 'reclutar', territorio: territorio.id, tropas: Math.min(maximo, faltan) };
    }
  }
  return null;
}

function atacar(vista: VistaPartida): Accion | null {
  const candidatos: { puntos: number; valor: Accion }[] = [];
  for (const territorio of misTerritorios(vista)) {
    const origen = territorio.id;
    const libres = tropasLibres(territorio);
    if (libres === 0) continue;
    for (const { territorio: destino, motivo } of opcionesTerritorio(vista, vista.yo, origen).atacar
      .destinos) {
      if (motivo) continue;
      const seguras = tropasParaOcupacionSegura(
        condicionesCombate(vista, vista.yo, { origen, destino, tropas: libres }),
      );
      const tropas = Math.min(libres, seguras);
      const probabilidad = probabilidadOcupacion(
        condicionesCombate(vista, vista.yo, { origen, destino, tropas }),
      );
      if (probabilidad < PROBABILIDAD_MINIMA) continue;
      candidatos.push({
        puntos:
          (preferencia(vista, origen, destino) * valorDe(vista, destino) * probabilidad) / tropas,
        valor: { tipo: 'atacar', origen, destino, tropas },
      });
    }
  }
  return mejor(candidatos);
}

/** Compra tropas donde antes permitan ocupar algo; si no alcanza para nada, refuerza el frente. */
function reclutarEnFrontera(vista: VistaPartida): Accion | null {
  const yo = vista.jugadores.find((j) => j.id === vista.yo);
  // Con la despensa en números rojos, más tropas solo traen hambre.
  if (!yo || yo.comida + yo.prevision.comida < 0) return null;

  const frente = buscarFrente(vista);
  const candidatos: { puntos: number; valor: Accion }[] = [];
  for (const territorio of misTerritorios(vista)) {
    const { maximo } = opcionesTerritorio(vista, vista.yo, territorio.id).reclutar;
    if (maximo === 0) continue;
    for (const destino of frente.get(territorio.id) ?? []) {
      const seguras = tropasParaOcupacionSegura(
        condicionesCombate(vista, vista.yo, { origen: territorio.id, destino, tropas: 1 }),
      );
      const faltan = Math.max(1, seguras - tropasLibres(territorio));
      candidatos.push({
        puntos: (preferencia(vista, territorio.id, destino) * valorDe(vista, destino)) / faltan,
        valor: {
          tipo: 'reclutar',
          territorio: territorio.id,
          tropas: Math.min(maximo, faltan),
        },
      });
    }
  }
  return mejor(candidatos);
}

/** Lleva tropas sobrantes a un vecino propio que no cubre su guarnición. */
function cubrirGuarnicion(vista: VistaPartida): Accion | null {
  for (const destino of misTerritorios(vista)) {
    const faltan = faltanTropas(destino);
    if (faltan === 0) continue;
    for (const origen of VECINOS[destino.id]) {
      if (vista.territorios[origen].dueno !== vista.yo) continue;
      const libres = tropasLibres(vista.territorios[origen]);
      if (libres > 0) {
        const tropas = Math.min(libres, faltan);
        return { tipo: 'mover', origen, destino: destino.id, tropas };
      }
    }
  }
  return null;
}

/** Acerca al frente, por territorio propio, las tropas que están lejos de él. */
function acercarAlFrente(vista: VistaPartida): Accion | null {
  const propios = misTerritorios(vista);
  const distancia = new Map([...buscarFrente(vista).keys()].map((id) => [id, 0]));
  // Un Map se puede ampliar mientras se recorre: hace de cola.
  for (const [id, pasos] of distancia) {
    for (const vecino of VECINOS[id]) {
      if (vista.territorios[vecino].dueno === vista.yo && !distancia.has(vecino)) {
        distancia.set(vecino, pasos + 1);
      }
    }
  }

  for (const territorio of propios) {
    const pasos = distancia.get(territorio.id) ?? 0;
    const libres = tropasLibres(territorio);
    if (pasos === 0 || libres === 0) continue;
    const destino = VECINOS[territorio.id].find((v) => distancia.get(v) === pasos - 1);
    if (destino) {
      return { tipo: 'mover', origen: territorio.id, destino, tropas: libres };
    }
  }
  return null;
}

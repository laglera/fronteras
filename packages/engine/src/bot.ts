import {
  MAPA,
  VECINOS,
  vecinosEnJuego,
  type Accion,
  type Territorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { siguienteAzar } from './azar';
import { condicionesCombate, probabilidadOcupacion, tropasParaOcupacionSegura } from './combate';
import { guarnicion, territoriosDe, tropasDisponibles } from './tablero';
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

const vecinosAjenos = (vista: VistaPartida, id: TerritorioId) =>
  vecinosEnJuego(vista.jugadores.length, id).filter(
    (v) => vista.territorios[v].dueno !== vista.yo,
  );

/** Tropas que pueden salir sin dejar el territorio por debajo de su guarnición. */
function tropasLibres(territorio: Territorio): number {
  return Math.max(
    0,
    Math.min(tropasDisponibles(territorio), territorio.tropas - guarnicion(territorio)),
  );
}

const faltanTropas = (territorio: Territorio) =>
  Math.max(0, guarnicion(territorio) - territorio.tropas);

/**
 * Factor entre `1 − VARIACION` y `1 + VARIACION` que depende solo de la vista. Evita que las
 * opciones equivalentes se decidan siempre por el orden del mapa, que favorecería a un asiento.
 */
function preferencia(vista: VistaPartida, origen: TerritorioId, destino: TerritorioId): number {
  const situacion = vista.jugadores.map((j) => `${j.id}:${j.numTropas}:${j.poblacionTotal}`);
  const clave = `${vista.yo}|${vista.turno.numero}|${situacion.join()}|${origen}|${destino}`;
  let azar = 0;
  for (let i = 0; i < clave.length; i++) azar = siguienteAzar(azar ^ clave.charCodeAt(i)).valor;
  return 1 + VARIACION * (azar / 0x80000000 - 1);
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
  for (const territorio of territoriosDe(vista, vista.yo)) {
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
  for (const territorio of territoriosDe(vista, vista.yo)) {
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

  const candidatos: { puntos: number; valor: Accion }[] = [];
  for (const territorio of territoriosDe(vista, vista.yo)) {
    const { maximo } = opcionesTerritorio(vista, vista.yo, territorio.id).reclutar;
    if (maximo === 0) continue;
    for (const destino of vecinosAjenos(vista, territorio.id)) {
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
  for (const destino of territoriosDe(vista, vista.yo)) {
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

/** Acerca las tropas del interior a la frontera más cercana por territorio propio. */
function acercarAlFrente(vista: VistaPartida): Accion | null {
  const propios = territoriosDe(vista, vista.yo);
  const distancia = new Map<TerritorioId, number>();
  for (const { id } of propios) {
    if (vecinosAjenos(vista, id).length > 0) distancia.set(id, 0);
  }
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

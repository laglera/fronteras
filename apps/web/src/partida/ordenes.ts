import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  VECINOS,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { Consultas } from '../motor/consultas';
import { jugadorDe } from '../jugadores';
import { pronombre } from '../textos';

/*
 * Qué se puede ordenar en el turno propio y con qué consecuencias. Son cuentas para informar:
 * decide el servidor.
 */

/** Qué se puede hacer desde cada territorio propio. */
export type Opciones = ReadonlyMap<TerritorioId, OpcionesTerritorio>;

export const opcionesPropias = (consultas: Consultas, vista: VistaPartida): Opciones =>
  new Map(
    TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).map((id) => [
      id,
      consultas.opcionesTerritorio(vista, vista.yo, id),
    ]),
  );

/** Tropas de un territorio que aún pueden salir de él: ni agotadas ni la que debe quedarse. */
export function tropasLibres(vista: VistaPartida, id: TerritorioId): number {
  const { tropas, agotadas } = vista.territorios[id];
  return Math.max(0, Math.min(tropas - agotadas, tropas - BALANCE.combate.tropasMinimasEnOrigen));
}

/** Tropas que se pueden comprar todavía entre todos los territorios. */
export function reclutables(vista: VistaPartida, opciones: Opciones): number {
  const oro = jugadorDe(vista, vista.yo)?.oro ?? 0;
  const caben = [...opciones.values()].reduce((suma, o) => suma + o.reclutar.maximo, 0);
  return Math.min(caben, Math.floor(oro / BALANCE.reclutar.oroPorTropa));
}

/**
 * Lo que se puede esperar de un ataque: conquistar ya, conquistar si antes se recluta, que decida
 * la suerte o que no haya manera en este turno.
 */
export type Alcance = 'ya' | 'reclutando' | 'suerte' | 'no';
const ORDEN_ALCANCE: readonly Alcance[] = ['ya', 'reclutando', 'suerte', 'no'];

/** La mejor forma de atacar un territorio desde otro. */
export interface Plan {
  origen: TerritorioId;
  destino: TerritorioId;
  alcance: Alcance;
  /** Tropas que pueden salir ahora mismo del origen. */
  libres: number;
  /** Tropas con las que la conquista es segura. */
  seguras: number;
  /** Tropas que conviene reclutar antes en el origen: las que faltan o, si no caben, las que caben. */
  reclutar: number;
  /** Tropas que se envían. */
  tropas: number;
  /** Con todas las tropas libres. null si no queda ninguna. */
  previa: VistaPreviaCombate | null;
}

const conUnaMas = (vista: VistaPartida, id: TerritorioId): VistaPartida => {
  const t = vista.territorios[id];
  // Con una tropa quieta y otra libre basta para preguntar cuántas harían falta.
  return {
    ...vista,
    territorios: { ...vista.territorios, [id]: { ...t, tropas: t.tropas + 2, agotadas: 0 } },
  };
};

function planDesde(
  consultas: Consultas,
  vista: VistaPartida,
  opciones: Opciones,
  origen: TerritorioId,
  destino: TerritorioId,
): Plan | null {
  const propias = opciones.get(origen);
  const motivo =
    propias?.atacar.destinos.find((d) => d.territorio === destino)?.motivo?.codigo ?? null;
  if (!propias || (motivo && motivo !== 'tropasInsuficientes')) return null;
  const libres = tropasLibres(vista, origen);
  const caben = propias.reclutar.maximo;
  if (libres + caben === 0) return null;

  const prever = (v: VistaPartida, tropas: number) => {
    const c = consultas.vistaPreviaCombate(v, vista.yo, { origen, destino, tropas });
    return c.ok ? c.previa : null;
  };
  const muestra = prever(conUnaMas(vista, origen), 1);
  if (!muestra) return null;
  const seguras = muestra.tropasParaOcupacionSegura;
  const previa = libres > 0 ? prever(vista, libres) : null;
  const comun = { origen, destino, libres, seguras, previa };

  if (libres >= seguras) {
    // Se envían todas las que sobran, para que la conquista quede defendida.
    const { tropas, guarnicion } = vista.territorios[origen];
    const sobran = Math.min(libres, tropas - guarnicion);
    return { ...comun, alcance: 'ya', reclutar: 0, tropas: Math.max(seguras, sobran) };
  }
  if (libres + caben >= seguras)
    return { ...comun, alcance: 'reclutando', reclutar: seguras - libres, tropas: seguras };
  const suerte = previa !== null && previa.ocupacion !== 'imposible';
  return { ...comun, alcance: suerte ? 'suerte' : 'no', reclutar: caben, tropas: libres };
}

/** Formas de atacar un territorio, de mejor a peor: una por cada territorio propio que llega. */
export function planesContra(
  consultas: Consultas,
  vista: VistaPartida,
  opciones: Opciones,
  destino: TerritorioId,
): readonly Plan[] {
  const descuida = ({ origen, tropas }: Plan) =>
    Number(vista.territorios[origen].tropas - tropas < vista.territorios[origen].guarnicion);
  return VECINOS[destino]
    .flatMap((origen) => planDesde(consultas, vista, opciones, origen, destino) ?? [])
    .sort(
      (a, b) =>
        ORDEN_ALCANCE.indexOf(a.alcance) - ORDEN_ALCANCE.indexOf(b.alcance) ||
        (a.alcance === 'reclutando' ? a.reclutar - b.reclutar : 0) ||
        (b.previa?.probabilidadOcupacion ?? 0) - (a.previa?.probabilidadOcupacion ?? 0) ||
        descuida(a) - descuida(b) ||
        b.libres - b.seguras - (a.libres - a.seguras),
    );
}

/** Todo lo que se puede conquistar con seguridad en este momento, reclutando antes si hace falta. */
export const conquistables = (
  consultas: Consultas,
  vista: VistaPartida,
  opciones: Opciones,
): ReadonlySet<TerritorioId> =>
  new Set(
    TERRITORIO_IDS.filter((id) => {
      if (opciones.has(id)) return false;
      const [mejor] = planesContra(consultas, vista, opciones, id);
      return mejor?.alcance === 'ya' || mejor?.alcance === 'reclutando';
    }),
  );

/** Ataques posibles desde un territorio, uno por objetivo. */
export const planesDesde = (
  consultas: Consultas,
  vista: VistaPartida,
  opciones: Opciones,
  origen: TerritorioId,
): readonly Plan[] =>
  VECINOS[origen].flatMap(
    (destino) => planDesde(consultas, vista, opciones, origen, destino) ?? [],
  );

/** Socio con el que un pacto impide atacar `id`, y cuántos pactos hay con él. */
export function socioDe(vista: VistaPartida, id: TerritorioId) {
  const { dueno } = vista.territorios[id];
  if (!dueno || dueno === vista.yo) return null;
  const pactos = vista.pactos.filter(
    (p) => p.jugadores.includes(vista.yo) && p.jugadores.includes(dueno),
  ).length;
  return pactos ? { apodo: jugadorDe(vista, dueno)?.apodo ?? '', pactos } : null;
}

/** Por qué no se puede atacar un territorio ajeno desde ningún sitio. */
export function motivoSinAtaque(
  vista: VistaPartida,
  opciones: Opciones,
  id: TerritorioId,
): string {
  const cerca = VECINOS[id].filter((v) => opciones.has(v));
  if (!cerca.length) return 'No tienes ningún territorio conectado con él.';
  const socio = socioDe(vista, id);
  if (socio)
    return socio.pactos > 1
      ? `Tienes dos pactos con ${socio.apodo}: para atacar, rompe los dos.`
      : `Tienes un pacto con ${socio.apodo}.`;
  const { motivo } = opciones.get(cerca[0]!)!.atacar;
  if (motivo && motivo.codigo !== 'tropasInsuficientes') return motivo.mensaje;
  const nombres = cerca.map((v) => MAPA[v].nombre).join(' y ');
  return `${nombres} ${cerca.length === 1 ? 'está' : 'están'} al lado, pero sin tropas libres para atacar${pronombre(id)}.`;
}

/** Por qué no se puede reclutar en un territorio propio, o null si se puede. */
export function motivoSinReclutar(opciones: Opciones, id: TerritorioId): string | null {
  const motivo = opciones.get(id)?.reclutar.motivo;
  if (!motivo) return null;
  switch (motivo.codigo) {
    case 'sinSuministro':
      return 'Sin camino hasta tu capital, aquí no puedes reclutar.';
    case 'limiteReclutamiento':
      return 'Aquí ya no caben más tropas nuevas en este turno.';
    case 'oroInsuficiente':
      return 'No te queda oro para más tropas.';
    default:
      return motivo.mensaje;
  }
}

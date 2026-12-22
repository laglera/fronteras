import {
  BALANCE,
  TERRITORIO_IDS,
  VECINOS,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { Consultas } from '../motor/consultas';

/*
 * Los tres pasos en que la interfaz ordena el turno. Las reglas no los conocen: admiten las
 * acciones en cualquier orden.
 */

export const PASOS = ['reclutar', 'atacar', 'mover'] as const;
export type Paso = (typeof PASOS)[number];

export const NOMBRE_PASO: Record<Paso, string> = {
  reclutar: 'Reclutar',
  atacar: 'Atacar',
  mover: 'Mover',
};

/** Qué se puede hacer desde cada territorio propio. */
export type Opciones = ReadonlyMap<TerritorioId, OpcionesTerritorio>;

export const opcionesPropias = (consultas: Consultas, vista: VistaPartida): Opciones =>
  new Map(
    TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).map((id) => [
      id,
      consultas.opcionesTerritorio(vista, vista.yo, id),
    ]),
  );

/** Adónde puede ir una orden que sale de `origen` en ese paso. */
export function destinosDe(
  opciones: Opciones,
  paso: Paso,
  origen: TerritorioId,
): readonly TerritorioId[] {
  const o = opciones.get(origen);
  if (!o || paso === 'reclutar') return [];
  if (paso === 'mover') return o.mover.destinos;
  return o.atacar.motivo
    ? []
    : o.atacar.destinos.filter((d) => !d.motivo).map((d) => d.territorio);
}

export const origenesDe = (opciones: Opciones, paso: Paso): readonly TerritorioId[] =>
  [...opciones.keys()].filter((id) => destinosDe(opciones, paso, id).length > 0);

/** Territorios desde los que se puede llevar a `destino` la orden de ese paso. */
export const origenesHacia = (opciones: Opciones, paso: Paso, destino: TerritorioId) =>
  origenesDe(opciones, paso).filter((id) => destinosDe(opciones, paso, id).includes(destino));

export const fortificables = (opciones: Opciones): readonly TerritorioId[] =>
  [...opciones].filter(([, o]) => !o.fortificar.motivo).map(([id]) => id);

/** Tropas de un territorio que aún pueden salir de él: ni agotadas ni la que debe quedarse. */
export function tropasLibres(vista: VistaPartida, id: TerritorioId): number {
  const { tropas, agotadas } = vista.territorios[id];
  return Math.max(0, Math.min(tropas - agotadas, tropas - BALANCE.combate.tropasMinimasEnOrigen));
}

/** Si al lado hay alguien a quien los pactos dejan atacar, aunque ahora falten tropas. */
const conEnemigos = ({ atacar }: OpcionesTerritorio) =>
  atacar.destinos.some(({ motivo }) => !motivo || motivo.codigo === 'tropasInsuficientes');

/** Por qué no se puede atacar desde ningún sitio. Solo vale si es verdad en todos. */
function motivoSinAtaques(vista: VistaPartida, opciones: Opciones): string {
  const todas = [...opciones];
  const general = todas.find(([, o]) => o.atacar.motivo?.codigo === 'ataqueProhibidoPrimeraRonda');
  if (general?.[1].atacar.motivo) return general[1].atacar.motivo.mensaje;
  if (todas.every(([, o]) => !o.atacar.destinos.length))
    return 'Ninguno de tus territorios tiene al lado a quién atacar.';
  const frontera = todas.filter(([, o]) => conEnemigos(o)).map(([id]) => id);
  if (!frontera.length) return 'Solo tienes al lado territorios de tus socios de pacto.';
  if (todas.some(([id]) => tropasLibres(vista, id) > 0))
    return 'Las tropas que te quedan no llegan a ningún enemigo.';
  const cansadas = frontera.filter((id) => vista.territorios[id].agotadas > 0).length;
  if (cansadas === frontera.length) return 'Tus tropas junto a enemigos ya han actuado.';
  return cansadas
    ? 'Tus tropas junto a enemigos ya han actuado o son muy pocas.'
    : 'Tienes muy pocas tropas junto a enemigos para atacar.';
}

function motivoSinReclutar(vista: VistaPartida, opciones: Opciones): string {
  const oro = vista.jugadores.find((j) => j.id === vista.yo)?.oro ?? 0;
  if (oro < BALANCE.reclutar.oroPorTropa) return 'No tienes oro para reclutar.';
  const codigos = new Set([...opciones.values()].map((o) => o.reclutar.motivo?.codigo));
  if (codigos.size === 1 && codigos.has('limiteReclutamiento'))
    return 'Ya has reclutado todo lo que cabe en este turno.';
  if (codigos.size === 1 && codigos.has('sinSuministro'))
    return 'Sin conexión con tu capital no puedes reclutar.';
  return 'Ninguno de tus territorios puede reclutar ahora.';
}

/** Por qué no hay nada que hacer en un paso, o null si lo hay. */
export function motivoVacio(vista: VistaPartida, opciones: Opciones, paso: Paso): string | null {
  switch (paso) {
    case 'reclutar': {
      const puede = [...opciones.values()].some((o) => !o.reclutar.motivo);
      return puede || fortificables(opciones).length ? null : motivoSinReclutar(vista, opciones);
    }
    case 'atacar':
      return origenesDe(opciones, paso).length ? null : motivoSinAtaques(vista, opciones);
    case 'mover':
      if (origenesDe(opciones, paso).length) return null;
      return [...opciones.keys()].some((id) => tropasLibres(vista, id) > 0)
        ? 'Las tropas que te quedan no tienen al lado otro territorio tuyo.'
        : 'No tienes tropas libres para mover.';
  }
}

/** Por qué desde un territorio con tropas libres no se puede atacar a ninguno de sus vecinos. */
export const motivoPactos = (opciones: Opciones, id: TerritorioId) =>
  VECINOS[id].some((v) => opciones.has(v))
    ? 'Al lado solo tiene territorios tuyos y de tus socios de pacto.'
    : 'Todos sus vecinos son de tus socios de pacto.';

/** Si ya se ha atacado o movido en este turno: al empezarlo no queda ninguna tropa agotada. */
export const haActuado = (vista: VistaPartida) =>
  Object.values(vista.territorios).some((t) => t.dueno === vista.yo && t.agotadas > 0);

/** Avanza hasta `paso` o, si no hay nada que hacer en él, hasta el siguiente que sirva de algo. */
export function avanzarA(vista: VistaPartida, opciones: Opciones, paso: Paso) {
  const saltados: string[] = [];
  let i = PASOS.indexOf(paso);
  for (; i < PASOS.length - 1; i++) {
    const motivo = motivoVacio(vista, opciones, PASOS[i]!);
    if (!motivo) break;
    saltados.push(motivo);
  }
  return { paso: PASOS[i]!, saltado: saltados.join(' ') || null };
}

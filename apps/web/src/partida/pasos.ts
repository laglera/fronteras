import {
  BALANCE,
  TERRITORIO_IDS,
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

/** Por qué no hay nada que hacer en un paso, o null si lo hay. */
export function motivoVacio(vista: VistaPartida, opciones: Opciones, paso: Paso): string | null {
  const todas = [...opciones.values()];
  switch (paso) {
    case 'reclutar': {
      if (todas.some((o) => !o.reclutar.motivo) || fortificables(opciones).length) return null;
      const oro = vista.jugadores.find((j) => j.id === vista.yo)?.oro ?? 0;
      return oro < BALANCE.reclutar.oroPorTropa
        ? 'No tienes oro para reclutar.'
        : 'Ninguno de tus territorios puede reclutar ahora.';
    }
    case 'atacar': {
      if (origenesDe(opciones, paso).length) return null;
      const primeraRonda = todas.find(
        (o) => o.atacar.motivo?.codigo === 'ataqueProhibidoPrimeraRonda',
      );
      if (primeraRonda?.atacar.motivo) return primeraRonda.atacar.motivo.mensaje;
      return todas.some((o) => !o.atacar.motivo)
        ? 'Solo tienes al lado territorios de tus socios de pacto.'
        : 'No tienes tropas libres para atacar.';
    }
    case 'mover':
      return origenesDe(opciones, paso).length ? null : 'No tienes tropas libres para mover.';
  }
}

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

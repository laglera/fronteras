import { BALANCE, type TerritorioId } from '@fronteras/shared';
import type { Opciones } from './pasos';

/**
 * Tropas marcadas para reclutar y aún sin comprar. Cada compra redondea hacia arriba la población
 * que cuesta: por eso se juntan y se envía una sola por territorio.
 */
export type Borrador = ReadonlyMap<TerritorioId, number>;

const { oroPorTropa } = BALANCE.reclutar;

export const marcadas = (borrador: Borrador) =>
  [...borrador.values()].reduce((suma, n) => suma + n, 0);

export const costeDe = (borrador: Borrador) => marcadas(borrador) * oroPorTropa;

/** Lo que aún cabe: en cada territorio y en total, contando el oro de todo el borrador. */
export function cupo(opciones: Opciones, borrador: Borrador, oro: number) {
  const porOro = Math.max(0, Math.floor((oro - costeDe(borrador)) / oroPorTropa));
  const en = (id: TerritorioId) =>
    Math.min(porOro, Math.max(0, (opciones.get(id)?.reclutar.maximo ?? 0) - (borrador.get(id) ?? 0)));
  const porTerritorios = [...opciones.keys()].reduce((suma, id) => suma + en(id), 0);
  return { total: Math.min(porOro, porTerritorios), en };
}

export function poner(borrador: Borrador, id: TerritorioId, tropas: number): Borrador {
  const nuevo = new Map(borrador);
  if (tropas > 0) nuevo.set(id, tropas);
  else nuevo.delete(id);
  return nuevo;
}

export const sumar = (a: Borrador, b: Borrador): Borrador =>
  [...b].reduce((suma, [id, n]) => poner(suma, id, (suma.get(id) ?? 0) + n), a);

/** Lo que sigue siendo posible del borrador si la partida ha cambiado desde que se marcó. */
export function ajustar(borrador: Borrador, opciones: Opciones, oro: number): Borrador {
  let nuevo: Borrador = new Map();
  for (const [id, tropas] of borrador)
    nuevo = poner(nuevo, id, Math.min(tropas, cupo(opciones, nuevo, oro).en(id)));
  return nuevo;
}

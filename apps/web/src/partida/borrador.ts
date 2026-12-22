import { BALANCE, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import type { Consultas } from '../motor/consultas';
import { opcionesPropias, type Opciones } from './pasos';

/**
 * Tropas marcadas para reclutar y aún sin comprar. Cada compra redondea hacia arriba la población
 * que cuesta: por eso se juntan y se envía una sola por territorio.
 */
export type Borrador = ReadonlyMap<TerritorioId, number>;

const { oroPorTropa, divisorPoblacion } = BALANCE.reclutar;
const { divisorGuarnicion, divisorMilicia } = BALANCE.poblacion;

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

/** Lo que cabría en cada territorio si sobrara el oro: distingue su tope de la falta de oro. */
export const topesDe = (consultas: Consultas, vista: VistaPartida): ReadonlyMap<TerritorioId, number> => {
  const jugadores = vista.jugadores.map((j) => (j.id === vista.yo ? { ...j, oro: Infinity } : j));
  const opciones = opcionesPropias(consultas, { ...vista, jugadores });
  return new Map([...opciones].map(([id, o]) => [id, o.reclutar.maximo]));
};

/** La partida como quedaría al reclutar lo marcado. Solo para informar: decide el servidor. */
export function conBorrador(
  consultas: Consultas,
  vista: VistaPartida,
  borrador: Borrador,
): VistaPartida {
  if (!borrador.size) return vista;
  const territorios = { ...vista.territorios };
  for (const [id, n] of borrador) {
    const t = territorios[id];
    const poblacion = t.poblacion - Math.ceil(n / divisorPoblacion);
    territorios[id] = {
      ...t,
      poblacion,
      tropas: t.tropas + n,
      reclutadasEsteTurno: t.reclutadasEsteTurno + n,
      guarnicion: Math.max(1, Math.ceil(poblacion / divisorGuarnicion)),
      milicia: Math.floor((poblacion * t.lealtad) / divisorMilicia),
    };
  }
  const pagada: VistaPartida = {
    ...vista,
    territorios,
    jugadores: vista.jugadores.map((j) =>
      j.id === vista.yo ? { ...j, oro: j.oro - costeDe(borrador) } : j,
    ),
  };
  const prevision = consultas.prever(pagada, vista.yo);
  return {
    ...pagada,
    jugadores: pagada.jugadores.map((j) => (j.id === vista.yo ? { ...j, prevision } : j)),
  };
}

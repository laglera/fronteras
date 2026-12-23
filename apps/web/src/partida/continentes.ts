import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_IDS,
  MAPA,
  TERRITORIO_IDS,
  type ContinenteId,
  type JugadorId,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import { enumerar } from '../textos';

/*
 * Quién tiene cada continente y a quién le falta poco. Todo sale de lo que se ve en el mapa.
 */

/** A quién le falta un solo territorio para tener un continente, y cuál. */
export interface Casi {
  jugadorId: JugadorId;
  continente: ContinenteId;
  falta: TerritorioId;
}

export const casiCompletos = (vista: VistaPartida): Casi[] =>
  CONTINENTE_IDS.flatMap((continente) =>
    vista.jugadores.flatMap(({ id: jugadorId }) => {
      const [falta, ...mas] = CONTINENTES[continente].territorios.filter(
        (t) => vista.territorios[t].dueno !== jugadorId,
      );
      return falta && !mas.length ? [{ jugadorId, continente, falta }] : [];
    }),
  );

export const duenoDe = (vista: VistaPartida, continente: ContinenteId) =>
  vista.jugadores.find((j) => j.continentes.includes(continente)) ?? null;

/** «Te falta México para tener América del Norte: +2 en cada turno.» Uno solo, el que más da. */
export function pistaPropia(vista: VistaPartida): string | null {
  const [mejor] = casiCompletos(vista)
    .filter((c) => c.jugadorId === vista.yo)
    .sort((a, b) => BALANCE.continentes[b.continente] - BALANCE.continentes[a.continente]);
  return mejor
    ? `Te falta ${MAPA[mejor.falta].nombre} para tener ${CONTINENTES[mejor.continente].nombre} entera: +${BALANCE.continentes[mejor.continente]} en cada turno.`
    : null;
}

/** Cómo está un continente, para la lista: de quién es o a quién le falta uno. */
export function situacionDe(vista: VistaPartida, continente: ContinenteId): string {
  const dueno = duenoDe(vista, continente);
  if (dueno) return dueno.id === vista.yo ? 'Es tuya' : `Es de ${dueno.apodo}`;
  const casi = casiCompletos(vista).filter((c) => c.continente === continente);
  if (!casi.length) return 'De nadie';
  return casi
    .map(
      ({ jugadorId, falta }) =>
        `${jugadorId === vista.yo ? 'Te falta' : `A ${jugadorDe(vista, jugadorId)?.apodo} le falta`} ${MAPA[falta].nombre}`,
    )
    .join('. ');
}

/** «+5: 4 por terreno (1 por cada 3 de tus 12 puntos) y 1 por Oceanía.» */
export function procedencia(
  vista: VistaPartida,
  evento: { tropas: number; porTerreno: number; continentes: readonly ContinenteId[] },
): string {
  const { tropas: total, porTerreno, continentes } = evento;
  const deContinentes = continentes.map(
    (c) => `${BALANCE.continentes[c]} por ${CONTINENTES[c].nombre}`,
  );
  const salida = continentes.reduce((n, c) => n - BALANCE.continentes[c], total - porTerreno);
  const puntos = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).reduce(
    (suma, id) => suma + MAPA[id].terreno,
    0,
  );
  const partes = [
    `${porTerreno} por terreno (1 por cada ${BALANCE.turno.terrenoPorTropa} de tus ${puntos} puntos)`,
    ...deContinentes,
    ...(salida > 0 ? [`${salida} por ser el primer turno`] : []),
  ];
  return `+${total}: ${enumerar(partes)}.`;
}

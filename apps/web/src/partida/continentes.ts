import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_IDS,
  MAPA,
  type ContinenteId,
  type JugadorId,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import { enumerar } from '../textos';
import { desglose, enUnaLinea, salidaDe } from './ganancia';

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

/** «Te falta México para tener América del Norte: +2 por turno.» Uno solo, el que más da. */
export function pistaPropia(vista: VistaPartida): string | null {
  const [mejor] = casiCompletos(vista)
    .filter((c) => c.jugadorId === vista.yo)
    .sort((a, b) => BALANCE.continentes[b.continente] - BALANCE.continentes[a.continente]);
  return mejor
    ? `Te falta ${MAPA[mejor.falta].nombre} para tener ${CONTINENTES[mejor.continente].nombre} entera: +${BALANCE.continentes[mejor.continente]} por turno.`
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

/** «+13: 3 grandes, +6 · 5 pequeños, +5 · Oceanía, +2.» Con lo que solo se recibe en el primer turno. */
export function procedencia(
  vista: VistaPartida,
  evento: { tropas: number; porTerritorios: number; continentes: readonly ContinenteId[] },
): string {
  const { tropas: total, porTerritorios, continentes } = evento;
  const salida = continentes.reduce((n, c) => n - BALANCE.continentes[c], total - porTerritorios);
  const partes = enUnaLinea(desglose(vista, vista.yo));
  if (salida <= 0) return `+${total}: ${partes}.`;
  const { motivos } = salidaDe(jugadorDe(vista, vista.yo)!);
  const porque = enumerar(motivos.map(({ tropas, motivo }) => `+${tropas} ${motivo}`));
  return `+${total}: ${partes} · solo este turno, ${porque}.`;
}

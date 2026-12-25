import {
  BALANCE,
  CONTINENTES,
  MAPA,
  TERRITORIO_IDS,
  tropasQueDa,
  type ContinenteId,
  type Jugador,
  type JugadorId,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { plural } from '../textos';

/*
 * Cuántas tropas gana cada jugador por turno y de dónde salen. Todo se puede contar en el mapa.
 */

/** Una línea del desglose. */
export interface Parte {
  clave: string;
  /** «3 grandes», «Europa». */
  nombre: string;
  tropas: number;
  /** Lo que da cada uno, si son varios territorios. */
  cadaUno?: number;
  territorios?: readonly TerritorioId[];
}

const TAMANOS = [
  ['grande', 'grandes'],
  ['pequeno', 'pequeños'],
] as const;

export function desglose(vista: VistaPartida, jugadorId: JugadorId): Parte[] {
  const suyos = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === jugadorId);
  const continentes = vista.jugadores.find((j) => j.id === jugadorId)?.continentes ?? [];
  const porTamano = TAMANOS.flatMap(([tamano, varios]): Parte[] => {
    const territorios = suyos.filter((id) => MAPA[id].tamano === tamano);
    const cadaUno = BALANCE.turno.tropasPorTamano[tamano];
    const uno = tamano === 'grande' ? 'grande' : 'pequeño';
    return territorios.length
      ? [
          {
            clave: tamano,
            nombre: plural(territorios.length, uno, varios),
            tropas: territorios.length * cadaUno,
            cadaUno,
            territorios,
          },
        ]
      : [];
  });
  return [
    ...porTamano,
    ...continentes.map((id) => ({
      clave: id,
      nombre: CONTINENTES[id].nombre,
      tropas: BALANCE.continentes[id],
    })),
  ];
}

/** «3 grandes, +6 · 5 pequeños, +5 · Europa, +2» */
export const enUnaLinea = (partes: readonly Parte[]) =>
  partes.map(({ nombre, tropas }) => `${nombre}, +${tropas}`).join(' · ');

/** El continente que completaría alguien al hacerse con un territorio, o null. */
export function continenteQueCompleta(
  vista: VistaPartida,
  id: TerritorioId,
  jugadorId: JugadorId = vista.yo,
): ContinenteId | null {
  const { continente } = MAPA[id];
  return CONTINENTES[continente].territorios.every(
    (t) => t === id || vista.territorios[t].dueno === jugadorId,
  )
    ? continente
    : null;
}

/** «Ganas +2 por turno, y +3 más por tener África entera.» */
export function loQueSeGana(vista: VistaPartida, id: TerritorioId): string {
  const continente = continenteQueCompleta(vista, id);
  const extra = continente
    ? `, y +${BALANCE.continentes[continente]} más por tener ${CONTINENTES[continente].nombre} entera`
    : '';
  return `Ganas +${tropasQueDa(id)} por turno${extra}.`;
}

const ORDINALES = ['1.º', '2.º', '3.º', '4.º'] as const;

/** Las tropas de más que alguien recibe en su primer turno, con el motivo de cada una. */
export function salidaDe({ asiento, salida }: Pick<Jugador, 'asiento' | 'salida'>) {
  const motivos = [
    ...(salida.turno ? [{ tropas: salida.turno, motivo: `por jugar en ${ORDINALES[asiento]} lugar` }] : []),
    ...(salida.zona ? [{ tropas: salida.zona, motivo: 'por su zona' }] : []),
  ];
  return { total: salida.turno + salida.zona, motivos };
}

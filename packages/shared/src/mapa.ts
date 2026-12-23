export const CUADRANTES = ['no', 'ne', 'so', 'se'] as const;
export const POSICIONES = ['a', 'b', 'c', 'd', 'e', 'f'] as const;

export type Cuadrante = (typeof CUADRANTES)[number];
export type Posicion = (typeof POSICIONES)[number];
export type TerritorioId = `${Cuadrante}-${Posicion}`;

/** Datos fijos de un territorio. Lo que cambia durante la partida está en `Territorio`. */
export interface FichaTerritorio {
  readonly id: TerritorioId;
  readonly nombre: string;
  readonly cuadrante: Cuadrante;
  readonly posicion: Posicion;
  /**
   * De 1 a 3 y no cambia nunca. Son las tropas que deben quedarse siempre en el territorio. Cuanta
   * más población suma un jugador, más tropas recibe cada turno.
   */
  readonly poblacion: number;
  /** Rejilla de 6 columnas × 4 filas, empezando en 0 arriba a la izquierda. */
  readonly columna: number;
  readonly fila: number;
}

const FICHAS_POSICION = {
  a: { poblacion: 3, columna: 0, fila: 0 },
  b: { poblacion: 2, columna: 1, fila: 0 },
  c: { poblacion: 1, columna: 2, fila: 0 },
  d: { poblacion: 2, columna: 0, fila: 1 },
  e: { poblacion: 1, columna: 1, fila: 1 },
  f: { poblacion: 3, columna: 2, fila: 1 },
} as const satisfies Record<Posicion, { poblacion: number; columna: number; fila: number }>;

const NOMBRES: Record<Cuadrante, Record<Posicion, string>> = {
  no: {
    a: 'Canadá Oeste',
    b: 'Canadá Este',
    c: 'Países Nórdicos',
    d: 'EE. UU. Oeste',
    e: 'EE. UU. Este',
    f: 'Europa Occidental',
  },
  ne: {
    a: 'Lejano Oriente Ruso',
    b: 'Siberia',
    c: 'Rusia',
    d: 'China y Japón',
    e: 'Asia Central',
    f: 'Europa del Este',
  },
  so: {
    a: 'Países Andinos',
    b: 'Brasil',
    c: 'África Austral',
    d: 'México',
    e: 'Colombia y Venezuela',
    f: 'Norte de África',
  },
  se: {
    a: 'Australia',
    b: 'Indonesia',
    c: 'África Oriental',
    d: 'Indochina',
    e: 'India',
    f: 'Egipto y Arabia',
  },
};

export const TERRITORIO_IDS: readonly TerritorioId[] = CUADRANTES.flatMap((c) =>
  POSICIONES.map((p): TerritorioId => `${c}-${p}`),
);

export const MAPA: Readonly<Record<TerritorioId, FichaTerritorio>> = Object.fromEntries(
  CUADRANTES.flatMap((cuadrante) =>
    POSICIONES.map((posicion) => {
      const p = FICHAS_POSICION[posicion];
      const ficha: FichaTerritorio = {
        id: `${cuadrante}-${posicion}`,
        nombre: NOMBRES[cuadrante][posicion],
        cuadrante,
        posicion,
        poblacion: p.poblacion,
        // El este y el sur son reflejos: las posiciones `a` quedan en las esquinas.
        columna: cuadrante.endsWith('e') ? 5 - p.columna : p.columna,
        fila: cuadrante.startsWith('s') ? 3 - p.fila : p.fila,
      };
      return [ficha.id, ficha];
    }),
  ),
) as Record<TerritorioId, FichaTerritorio>;

const DENTRO: readonly (readonly [Posicion, Posicion])[] = [
  ['a', 'b'],
  ['b', 'c'],
  ['a', 'd'],
  ['b', 'e'],
  ['c', 'f'],
  ['d', 'e'],
  ['e', 'f'],
];

/** Las 40 conexiones, cada una una sola vez. Valen en los dos sentidos. */
export const CONEXIONES: readonly (readonly [TerritorioId, TerritorioId])[] = [
  ...CUADRANTES.flatMap((c) =>
    DENTRO.map(([p, q]): [TerritorioId, TerritorioId] => [`${c}-${p}`, `${c}-${q}`]),
  ),
  ...(['c', 'f'] as const).flatMap((p): [TerritorioId, TerritorioId][] => [
    [`no-${p}`, `ne-${p}`],
    [`so-${p}`, `se-${p}`],
  ]),
  ...(['d', 'e', 'f'] as const).flatMap((p): [TerritorioId, TerritorioId][] => [
    [`no-${p}`, `so-${p}`],
    [`ne-${p}`, `se-${p}`],
  ]),
  ['no-f', 'se-f'],
  ['ne-f', 'so-f'],
];

export const VECINOS: Readonly<Record<TerritorioId, readonly TerritorioId[]>> = Object.fromEntries(
  TERRITORIO_IDS.map((id) => [
    id,
    CONEXIONES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])),
  ]),
) as unknown as Record<TerritorioId, readonly TerritorioId[]>;

export function sonVecinos(a: TerritorioId, b: TerritorioId): boolean {
  return VECINOS[a].includes(b);
}

/**
 * Cuadrante de cada asiento, por número de jugadores. El asiento 0 juega primero. No hay partidas
 * de 3: un bot ocupa el cuarto puesto, porque con un cuadrante vacío su vecino ganaría casi siempre.
 */
export const CUADRANTES_POR_JUGADORES = {
  2: ['no', 'se'],
  4: ['no', 'ne', 'so', 'se'],
} as const satisfies Record<2 | 4, readonly Cuadrante[]>;

export const POSICIONES_INICIALES: readonly Posicion[] = ['a', 'b', 'd', 'e'];

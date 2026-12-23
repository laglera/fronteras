export const CUADRANTES = ['no', 'ne', 'so', 'se'] as const;
export const POSICIONES = ['a', 'b', 'c', 'd', 'e', 'f'] as const;

export type Cuadrante = (typeof CUADRANTES)[number];
export type Posicion = (typeof POSICIONES)[number];
export type TerritorioId = `${Cuadrante}-${Posicion}`;

/** Extensión de un territorio: 3 grande, 2 mediano y 1 pequeño. */
export type Terreno = 1 | 2 | 3;

/** Datos fijos de un territorio. Lo que cambia durante la partida está en `Territorio`. */
export interface FichaTerritorio {
  readonly id: TerritorioId;
  readonly nombre: string;
  readonly cuadrante: Cuadrante;
  readonly posicion: Posicion;
  /** No cambia nunca. Cuanto más terreno suma un jugador, más tropas recibe cada turno. */
  readonly terreno: Terreno;
  /** Rejilla de 6 columnas × 4 filas, empezando en 0 arriba a la izquierda. */
  readonly columna: number;
  readonly fila: number;
}

const CELDAS = {
  a: { columna: 0, fila: 0 },
  b: { columna: 1, fila: 0 },
  c: { columna: 2, fila: 0 },
  d: { columna: 0, fila: 1 },
  e: { columna: 1, fila: 1 },
  f: { columna: 2, fila: 1 },
} as const satisfies Record<Posicion, { columna: number; fila: number }>;

/** Según la superficie que ocupa cada territorio en el mapa: 8 de cada tamaño. */
const TERRENO: Record<Cuadrante, Record<Posicion, Terreno>> = {
  no: { a: 3, b: 2, c: 1, d: 2, e: 1, f: 1 },
  ne: { a: 3, b: 2, c: 2, d: 3, e: 2, f: 1 },
  so: { a: 2, b: 3, c: 3, d: 1, e: 1, f: 3 },
  se: { a: 3, b: 1, c: 2, d: 1, e: 2, f: 3 },
};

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
      const p = CELDAS[posicion];
      const ficha: FichaTerritorio = {
        id: `${cuadrante}-${posicion}`,
        nombre: NOMBRES[cuadrante][posicion],
        cuadrante,
        posicion,
        terreno: TERRENO[cuadrante][posicion],
        // El este y el sur son reflejos: las posiciones `a` quedan en las esquinas.
        columna: cuadrante.endsWith('e') ? 5 - p.columna : p.columna,
        fila: cuadrante.startsWith('s') ? 3 - p.fila : p.fila,
      };
      return [ficha.id, ficha];
    }),
  ),
) as Record<TerritorioId, FichaTerritorio>;

export const CONTINENTE_IDS = [
  'norteamerica',
  'sudamerica',
  'europa',
  'africa',
  'asia',
  'oceania',
] as const;
export type ContinenteId = (typeof CONTINENTE_IDS)[number];

/** Quien tiene todos sus territorios recibe más tropas: cuántas está en `BALANCE.continentes`. */
export interface FichaContinente {
  readonly id: ContinenteId;
  readonly nombre: string;
  readonly territorios: readonly TerritorioId[];
}

export const CONTINENTES: Readonly<Record<ContinenteId, FichaContinente>> = {
  norteamerica: {
    id: 'norteamerica',
    nombre: 'América del Norte',
    territorios: ['no-a', 'no-b', 'no-d', 'no-e', 'so-d'],
  },
  sudamerica: {
    id: 'sudamerica',
    nombre: 'América del Sur',
    territorios: ['so-a', 'so-b', 'so-e'],
  },
  europa: { id: 'europa', nombre: 'Europa', territorios: ['no-c', 'no-f', 'ne-c', 'ne-f'] },
  africa: {
    id: 'africa',
    nombre: 'África con Arabia',
    territorios: ['so-c', 'so-f', 'se-c', 'se-f'],
  },
  asia: {
    id: 'asia',
    nombre: 'Asia',
    territorios: ['ne-a', 'ne-b', 'ne-d', 'ne-e', 'se-d', 'se-e'],
  },
  oceania: { id: 'oceania', nombre: 'Oceanía', territorios: ['se-a', 'se-b'] },
};

/** El continente al que pertenece cada territorio. */
export const CONTINENTE_DE: Readonly<Record<TerritorioId, ContinenteId>> = Object.fromEntries(
  CONTINENTE_IDS.flatMap((id) => CONTINENTES[id].territorios.map((t) => [t, id])),
) as Record<TerritorioId, ContinenteId>;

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

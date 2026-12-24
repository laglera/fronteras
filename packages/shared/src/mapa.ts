export const CONTINENTE_IDS = [
  'norteamerica',
  'sudamerica',
  'europa',
  'africa',
  'asia',
  'oceania',
] as const;
export type ContinenteId = (typeof CONTINENTE_IDS)[number];

/** Extensión de un territorio: 3 grande, 2 mediano y 1 pequeño. */
export type Terreno = 1 | 2 | 3;

interface DatosTerritorio {
  readonly nombre: string;
  readonly continente: ContinenteId;
  /**
   * Según su superficie real: grande con más de 5 millones de km² y pequeño con menos de 2. No
   * cambia nunca. Cuanto más terreno suma un jugador, más tropas recibe cada turno.
   */
  readonly terreno: Terreno;
}

const TERRITORIOS = {
  'alaska-y-canada-oeste': {
    nombre: 'Alaska y Canadá Oeste',
    continente: 'norteamerica',
    terreno: 3,
  },
  'canada-este': { nombre: 'Canadá Este', continente: 'norteamerica', terreno: 3 },
  groenlandia: { nombre: 'Groenlandia', continente: 'norteamerica', terreno: 2 },
  'ee-uu-oeste': { nombre: 'EE. UU. Oeste', continente: 'norteamerica', terreno: 2 },
  'ee-uu-este': { nombre: 'EE. UU. Este', continente: 'norteamerica', terreno: 2 },
  'mexico-y-centroamerica': {
    nombre: 'México y Centroamérica',
    continente: 'norteamerica',
    terreno: 2,
  },
  'colombia-y-venezuela': { nombre: 'Colombia y Venezuela', continente: 'sudamerica', terreno: 2 },
  'peru-y-bolivia': { nombre: 'Perú y Bolivia', continente: 'sudamerica', terreno: 2 },
  brasil: { nombre: 'Brasil', continente: 'sudamerica', terreno: 3 },
  'argentina-y-chile': { nombre: 'Argentina y Chile', continente: 'sudamerica', terreno: 2 },
  'islas-britanicas': { nombre: 'Islas Británicas', continente: 'europa', terreno: 1 },
  'espana-y-francia': { nombre: 'España y Francia', continente: 'europa', terreno: 1 },
  'europa-central': { nombre: 'Europa Central', continente: 'europa', terreno: 1 },
  'paises-nordicos': { nombre: 'Países Nórdicos', continente: 'europa', terreno: 1 },
  'ucrania-y-balcanes': { nombre: 'Ucrania y Balcanes', continente: 'europa', terreno: 1 },
  rusia: { nombre: 'Rusia', continente: 'europa', terreno: 2 },
  magreb: { nombre: 'Magreb', continente: 'africa', terreno: 2 },
  'egipto-y-libia': { nombre: 'Egipto y Libia', continente: 'africa', terreno: 2 },
  'africa-occidental': { nombre: 'África Occidental', continente: 'africa', terreno: 3 },
  'africa-central': { nombre: 'África Central', continente: 'africa', terreno: 3 },
  'africa-oriental': { nombre: 'África Oriental', continente: 'africa', terreno: 2 },
  'africa-austral': { nombre: 'África Austral', continente: 'africa', terreno: 3 },
  siberia: { nombre: 'Siberia', continente: 'asia', terreno: 3 },
  'lejano-oriente': { nombre: 'Lejano Oriente', continente: 'asia', terreno: 3 },
  'asia-central': { nombre: 'Asia Central', continente: 'asia', terreno: 2 },
  'oriente-medio': { nombre: 'Oriente Medio', continente: 'asia', terreno: 3 },
  india: { nombre: 'India', continente: 'asia', terreno: 2 },
  china: { nombre: 'China', continente: 'asia', terreno: 3 },
  'japon-y-corea': { nombre: 'Japón y Corea', continente: 'asia', terreno: 1 },
  indochina: { nombre: 'Indochina', continente: 'asia', terreno: 1 },
  'indonesia-y-filipinas': { nombre: 'Indonesia y Filipinas', continente: 'oceania', terreno: 2 },
  australia: { nombre: 'Australia', continente: 'oceania', terreno: 3 },
} as const satisfies Record<string, DatosTerritorio>;

export type TerritorioId = keyof typeof TERRITORIOS;

/** Datos fijos de un territorio. Lo que cambia durante la partida está en `Territorio`. */
export interface FichaTerritorio extends DatosTerritorio {
  readonly id: TerritorioId;
}

export const TERRITORIO_IDS = Object.keys(TERRITORIOS) as readonly TerritorioId[];

export const MAPA = Object.fromEntries(
  TERRITORIO_IDS.map((id): [TerritorioId, FichaTerritorio] => [id, { id, ...TERRITORIOS[id] }]),
) as Readonly<Record<TerritorioId, FichaTerritorio>>;

/** Quien tiene todos sus territorios recibe más tropas: cuántas está en `BALANCE.continentes`. */
export interface FichaContinente {
  readonly id: ContinenteId;
  readonly nombre: string;
  readonly territorios: readonly TerritorioId[];
}

const NOMBRES_CONTINENTES: Record<ContinenteId, string> = {
  norteamerica: 'América del Norte',
  sudamerica: 'América del Sur',
  europa: 'Europa',
  africa: 'África',
  asia: 'Asia',
  oceania: 'Oceanía',
};

export const CONTINENTES = Object.fromEntries(
  CONTINENTE_IDS.map((id): [ContinenteId, FichaContinente] => [
    id,
    {
      id,
      nombre: NOMBRES_CONTINENTES[id],
      territorios: TERRITORIO_IDS.filter((t) => MAPA[t].continente === id),
    },
  ]),
) as Readonly<Record<ContinenteId, FichaContinente>>;

type Conexion = readonly [TerritorioId, TerritorioId];

/** Territorios que se tocan: siempre se puede pasar de uno a otro. */
export const FRONTERAS: readonly Conexion[] = [
  ['alaska-y-canada-oeste', 'canada-este'],
  ['alaska-y-canada-oeste', 'ee-uu-oeste'],
  ['alaska-y-canada-oeste', 'ee-uu-este'],
  ['canada-este', 'ee-uu-este'],
  ['ee-uu-oeste', 'ee-uu-este'],
  ['ee-uu-oeste', 'mexico-y-centroamerica'],
  ['ee-uu-este', 'mexico-y-centroamerica'],
  ['mexico-y-centroamerica', 'colombia-y-venezuela'],
  ['colombia-y-venezuela', 'peru-y-bolivia'],
  ['colombia-y-venezuela', 'brasil'],
  ['peru-y-bolivia', 'brasil'],
  ['peru-y-bolivia', 'argentina-y-chile'],
  ['brasil', 'argentina-y-chile'],
  ['espana-y-francia', 'europa-central'],
  ['europa-central', 'paises-nordicos'],
  ['europa-central', 'ucrania-y-balcanes'],
  ['paises-nordicos', 'rusia'],
  ['ucrania-y-balcanes', 'rusia'],
  ['ucrania-y-balcanes', 'oriente-medio'],
  ['rusia', 'siberia'],
  ['rusia', 'asia-central'],
  ['rusia', 'oriente-medio'],
  ['magreb', 'egipto-y-libia'],
  ['magreb', 'africa-occidental'],
  ['egipto-y-libia', 'africa-occidental'],
  ['egipto-y-libia', 'africa-central'],
  ['egipto-y-libia', 'oriente-medio'],
  ['africa-occidental', 'africa-central'],
  ['africa-central', 'africa-oriental'],
  ['africa-central', 'africa-austral'],
  ['africa-oriental', 'africa-austral'],
  ['siberia', 'lejano-oriente'],
  ['siberia', 'asia-central'],
  ['siberia', 'china'],
  ['lejano-oriente', 'china'],
  ['lejano-oriente', 'japon-y-corea'],
  ['asia-central', 'oriente-medio'],
  ['asia-central', 'india'],
  ['asia-central', 'china'],
  ['oriente-medio', 'india'],
  ['india', 'china'],
  ['india', 'indochina'],
  ['china', 'japon-y-corea'],
  ['china', 'indochina'],
  ['indochina', 'indonesia-y-filipinas'],
];

/** Los que no se tocan pero están unidos por mar. */
export const RUTAS_MARITIMAS: readonly Conexion[] = [
  ['groenlandia', 'canada-este'],
  ['groenlandia', 'paises-nordicos'],
  ['canada-este', 'islas-britanicas'],
  ['islas-britanicas', 'espana-y-francia'],
  ['islas-britanicas', 'paises-nordicos'],
  ['espana-y-francia', 'magreb'],
  ['brasil', 'africa-occidental'],
  ['africa-austral', 'indonesia-y-filipinas'],
  ['indonesia-y-filipinas', 'australia'],
];

/** Todas las conexiones, cada una una sola vez. Valen en los dos sentidos. */
export const CONEXIONES: readonly Conexion[] = [...FRONTERAS, ...RUTAS_MARITIMAS];

export const VECINOS = Object.fromEntries(
  TERRITORIO_IDS.map((id) => [
    id,
    CONEXIONES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])),
  ]),
) as unknown as Readonly<Record<TerritorioId, readonly TerritorioId[]>>;

export function sonVecinos(a: TerritorioId, b: TerritorioId): boolean {
  return VECINOS[a].includes(b);
}

/**
 * Los cuatro territorios con los que empieza cada jugador. Están seguidos y ninguno toca a los de
 * otro, tampoco por mar: como lo recién conquistado no puede atacar, nadie pierde un territorio
 * antes de jugar.
 */
export const SALIDAS = {
  europa: ['espana-y-francia', 'europa-central', 'paises-nordicos', 'rusia'],
  america: [
    'alaska-y-canada-oeste',
    'ee-uu-oeste',
    'mexico-y-centroamerica',
    'colombia-y-venezuela',
  ],
  asia: ['lejano-oriente', 'china', 'japon-y-corea', 'indochina'],
  africa: ['africa-occidental', 'africa-central', 'africa-oriental', 'africa-austral'],
} as const satisfies Record<string, readonly TerritorioId[]>;
export type SalidaId = keyof typeof SALIDAS;

/**
 * Salida de cada asiento, por número de jugadores. El asiento 0 juega primero. No hay partidas de
 * 3: un bot ocupa el cuarto puesto, porque con una salida vacía su vecino ganaría casi siempre.
 */
export const SALIDAS_POR_JUGADORES = {
  2: ['africa', 'asia'],
  4: ['africa', 'europa', 'america', 'asia'],
} as const satisfies Record<2 | 4, readonly SalidaId[]>;

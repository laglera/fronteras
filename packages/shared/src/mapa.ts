export const CONTINENTE_IDS = [
  'norteamerica',
  'sudamerica',
  'europa',
  'africa',
  'asia',
  'oceania',
] as const;
export type ContinenteId = (typeof CONTINENTE_IDS)[number];

/** Grande, con más de 5 millones de km²; pequeño, los demás. */
export type Tamano = 'grande' | 'pequeno';

interface DatosTerritorio {
  readonly nombre: string;
  readonly continente: ContinenteId;
  /** Según su superficie real: no cambia nunca. Decide las tropas que da cada turno. */
  readonly tamano: Tamano;
}

const TERRITORIOS = {
  'alaska-y-canada-oeste': {
    nombre: 'Alaska y Canadá Oeste',
    continente: 'norteamerica',
    tamano: 'grande',
  },
  'canada-este': { nombre: 'Canadá Este', continente: 'norteamerica', tamano: 'grande' },
  groenlandia: { nombre: 'Groenlandia', continente: 'norteamerica', tamano: 'pequeno' },
  'ee-uu-oeste': { nombre: 'EE. UU. Oeste', continente: 'norteamerica', tamano: 'pequeno' },
  'ee-uu-este': { nombre: 'EE. UU. Este', continente: 'norteamerica', tamano: 'pequeno' },
  'mexico-y-centroamerica': {
    nombre: 'México y Centroamérica',
    continente: 'norteamerica',
    tamano: 'pequeno',
  },
  'colombia-y-venezuela': { nombre: 'Colombia y Venezuela', continente: 'sudamerica', tamano: 'pequeno' },
  'peru-y-bolivia': { nombre: 'Perú y Bolivia', continente: 'sudamerica', tamano: 'pequeno' },
  brasil: { nombre: 'Brasil', continente: 'sudamerica', tamano: 'grande' },
  'argentina-y-chile': { nombre: 'Argentina y Chile', continente: 'sudamerica', tamano: 'pequeno' },
  'islas-britanicas': { nombre: 'Islas Británicas', continente: 'europa', tamano: 'pequeno' },
  'espana-y-francia': { nombre: 'España y Francia', continente: 'europa', tamano: 'pequeno' },
  'europa-central': { nombre: 'Europa Central', continente: 'europa', tamano: 'pequeno' },
  'paises-nordicos': { nombre: 'Países Nórdicos', continente: 'europa', tamano: 'pequeno' },
  'ucrania-y-balcanes': { nombre: 'Ucrania y Balcanes', continente: 'europa', tamano: 'pequeno' },
  rusia: { nombre: 'Rusia', continente: 'europa', tamano: 'pequeno' },
  magreb: { nombre: 'Magreb', continente: 'africa', tamano: 'pequeno' },
  'egipto-y-libia': { nombre: 'Egipto y Libia', continente: 'africa', tamano: 'pequeno' },
  'africa-occidental': { nombre: 'África Occidental', continente: 'africa', tamano: 'grande' },
  'africa-central': { nombre: 'África Central', continente: 'africa', tamano: 'grande' },
  'africa-oriental': { nombre: 'África Oriental', continente: 'africa', tamano: 'pequeno' },
  'africa-austral': { nombre: 'África Austral', continente: 'africa', tamano: 'grande' },
  siberia: { nombre: 'Siberia', continente: 'asia', tamano: 'grande' },
  'lejano-oriente': { nombre: 'Lejano Oriente', continente: 'asia', tamano: 'grande' },
  'asia-central': { nombre: 'Asia Central', continente: 'asia', tamano: 'pequeno' },
  'oriente-medio': { nombre: 'Oriente Medio', continente: 'asia', tamano: 'grande' },
  india: { nombre: 'India', continente: 'asia', tamano: 'pequeno' },
  china: { nombre: 'China', continente: 'asia', tamano: 'grande' },
  'japon-y-corea': { nombre: 'Japón y Corea', continente: 'asia', tamano: 'pequeno' },
  indochina: { nombre: 'Indochina', continente: 'asia', tamano: 'pequeno' },
  'indonesia-y-filipinas': { nombre: 'Indonesia y Filipinas', continente: 'oceania', tamano: 'pequeno' },
  australia: { nombre: 'Australia', continente: 'oceania', tamano: 'grande' },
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
  // Estas dos cruzan el Pacífico: salen por un borde del mapa y entran por el otro.
  ['alaska-y-canada-oeste', 'lejano-oriente'],
  ['australia', 'argentina-y-chile'],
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

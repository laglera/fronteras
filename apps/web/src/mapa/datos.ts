import type { ContinenteId, TerritorioId } from '@fronteras/shared';
import datos from './datos/territorios.json';

/*
 * Dibujo del mapamundi, en unidades de un lienzo de 1440 × 900 con proyección de Miller. Los
 * contornos salen de Natural Earth. Aquí está lo imprescindible para jugar; las fronteras y los
 * nombres de los países se cargan aparte, al acercarse.
 */

export type Punto = readonly [x: number, y: number];

export const LIENZO = { ancho: 1440, alto: 900 } as const;
/** Parte del lienzo que se enseña al ver todo el mundo. */
export const MUNDO = { x1: 0, y1: 60, x2: 1440, y2: 754 } as const;

export interface DibujoTerritorio {
  /** Nombre partido en líneas para rotularlo. */
  lineas: readonly string[];
  /** Centro de la pastilla con las tropas. */
  etiqueta: Punto;
  contorno: string;
}

interface Tramo {
  entre: readonly [TerritorioId, TerritorioId];
  puntos: readonly Punto[];
}

const { territorios, rutas, cerradas, continentes } = datos as unknown as {
  territorios: Record<TerritorioId, DibujoTerritorio>;
  rutas: readonly Tramo[];
  cerradas: readonly Tramo[];
  continentes: string;
};

export const TERRITORIOS = territorios;
/** Conexiones por mar: van de `puntos[0]` a `puntos[1]`. */
export const RUTAS_MARITIMAS = rutas;
/** Territorios que se tocan y no están conectados: un triángulo en cada punto. */
export const FRONTERAS_CERRADAS = cerradas;

/** Líneas de tierra que separan un continente de otro. */
export const LINDES_CONTINENTES = continentes;
/** Dónde puede rotularse cada continente, por orden: en el mar, a su lado. */
export const SITIOS_CONTINENTES: Record<ContinenteId, readonly Punto[]> = {
  norteamerica: [
    [118, 350],
    [118, 390],
    [480, 385],
  ],
  sudamerica: [
    [290, 540],
    [270, 570],
    [250, 620],
  ],
  europa: [
    [575, 262],
    [540, 232],
  ],
  africa: [
    [620, 500],
    [610, 560],
    [610, 610],
  ],
  asia: [
    [1265, 330],
    [1290, 400],
  ],
  oceania: [
    [1040, 560],
    [1020, 600],
  ],
};

/**
 * Posición del rótulo de cerca, para no tapar los nombres de los países. Los que no están usan la
 * etiqueta normal.
 */
const ETIQUETAS_DE_CERCA: Partial<Record<TerritorioId, Punto>> = {
  'no-a': [150, 178],
  'no-c': [654, 192],
  'no-e': [318, 348],
  'no-f': [605, 287.7],
  'ne-a': [1160, 172],
  'ne-c': [832, 226],
  'ne-e': [901, 328.7],
  'ne-f': [798, 301],
  'so-a': [352, 572],
  'so-c': [712, 516],
  'so-d': [226, 376],
  'so-e': [360, 446],
  'so-f': [668, 365],
  'se-b': [1096, 470],
  'se-c': [822, 520],
  'se-d': [1078, 412],
  'se-f': [808, 361],
};

export const etiquetaDe = (id: TerritorioId, deCerca: boolean): Punto =>
  (deCerca && ETIQUETAS_DE_CERCA[id]) || TERRITORIOS[id].etiqueta;

/** [nombre, x, y, superficie en unidades del lienzo], de mayor a menor superficie. */
export type NombrePais = readonly [nombre: string, x: number, y: number, superficie: number];

export interface Paises {
  /** Solo los bordes entre dos países, sin las costas. */
  fronteras: string;
  nombres: readonly NombrePais[];
}

let paises: Promise<Paises> | null = null;
/** Un solo archivo aparte, que se pide la primera vez que hace falta. */
export function cargarPaises(): Promise<Paises> {
  paises ??= import('./datos/paises.json').then(
    (m) => m.default as unknown as Paises,
    (error: unknown) => {
      paises = null;
      throw error;
    },
  );
  return paises;
}

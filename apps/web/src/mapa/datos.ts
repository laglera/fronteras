import type { ContinenteId, TerritorioId } from '@fronteras/shared';
import datos from './datos/territorios.json';

/*
 * Dibujo del mapamundi, en unidades de un lienzo de 1440 × 900 con proyección de Miller. Los
 * contornos salen de Natural Earth, con dos detalles exagerados para que se vea por dónde se pasa: el
 * contacto de Corea con Rusia y el estrecho de Adén. Aquí está lo imprescindible para jugar; las fronteras y los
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
  /** Lo mismo al acercarse, cuando el nombre va en una línea a su derecha. */
  deCerca: Punto;
  /** Y con el mapa lejos: las pastillas se separan lo justo para no taparse. */
  deLejos: Punto;
  contorno: string;
}

interface Tramo {
  entre: readonly [TerritorioId, TerritorioId];
  puntos: readonly Punto[];
}

const { territorios, rutas, fronteras, continentes, cortas } = datos as unknown as {
  territorios: Record<TerritorioId, DibujoTerritorio>;
  rutas: readonly Tramo[];
  fronteras: string;
  continentes: string;
  cortas: { fronteras: string; continentes: string };
};

export const TERRITORIOS = territorios;

interface Orilla {
  /** El contorno, sin los islotes que un borde ancho taparía enteros. */
  camino: string;
  /** Qué parte del grosor normal admite el borde: menos de 1 en las islas estrechas. */
  grosor: number;
}

/** Superficie entre perímetro desde la que un trozo de tierra tiene sitio para un borde entero. */
const ANCHURA_HOLGADA = 6;
const ANCHURA_MINIMA = 5.5;

function orillaDe({ contorno }: DibujoTerritorio): Orilla {
  const trozos = contorno
    .split('M')
    .slice(1)
    .map((camino) => {
      const puntos = camino.replace('Z', '').split('L').map((p) => p.split(' ').map(Number) as [number, number]);
      let superficie = 0;
      let perimetro = 0;
      puntos.forEach(([x1, y1], i) => {
        const [x2, y2] = puntos[(i + 1) % puntos.length]!;
        superficie += (x1 * y2 - x2 * y1) / 2;
        perimetro += Math.hypot(x2 - x1, y2 - y1);
      });
      return { camino, superficie: Math.abs(superficie), anchura: Math.abs(superficie) / perimetro };
    })
    .sort((a, b) => b.superficie - a.superficie);
  const mayor = trozos[0]!;
  return {
    camino: trozos
      .filter((t) => t.anchura > ANCHURA_MINIMA || t.superficie > mayor.superficie * 0.4)
      .map((t) => `M${t.camino}`)
      .join(''),
    grosor: Math.min(1, mayor.anchura / ANCHURA_HOLGADA),
  };
}

/** Por dónde va el borde interior de cada territorio. */
export const ORILLAS = Object.fromEntries(
  Object.entries(territorios).map(([id, t]) => [id, orillaDe(t)]),
) as Record<TerritorioId, Orilla>;

/** Conexiones por mar: van de `puntos[0]` a `puntos[1]`. Las que dan la vuelta, en `cruces.ts`. */
export const RUTAS = rutas;
/** Líneas entre territorios que se tocan, dentro de un continente y entre dos. */
export const LINDES = { territorios: fronteras, continentes } as const;
/** Los tramos tan cortos que apenas se verían: van también en `LINDES`. */
export const LINDES_CORTAS = { territorios: cortas.fronteras, continentes: cortas.continentes } as const;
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
    [530, 338],
    [490, 338],
    [470, 300],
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

export type Nivel = 'lejos' | 'medio' | 'cerca';

/** De lejos solo caben los números. De cerca se ven los países y los nombres van en una línea. */
export const nivelDe = (escala: number): Nivel =>
  escala >= 1.9 ? 'cerca' : escala < 0.6 ? 'lejos' : 'medio';

const SITIO = { lejos: 'deLejos', medio: 'etiqueta', cerca: 'deCerca' } as const;
export const etiquetaDe = (id: TerritorioId, nivel: Nivel): Punto =>
  TERRITORIOS[id][SITIO[nivel]];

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

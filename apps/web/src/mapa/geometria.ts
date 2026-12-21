import { CONEXIONES, MAPA, TERRITORIO_IDS, type TerritorioId } from '@fronteras/shared';

/*
 * Dibujo del mapa. Una rejilla de 6 × 4 con los vértices desplazados y los lados quebrados como
 * una línea de costa. Cada lado se calcula una sola vez y lo comparten sus dos territorios, así
 * que siempre encajan. Es determinista: el mapa sale igual en todas las pantallas.
 */

export type Punto = readonly [x: number, y: number];

export interface Medidas {
  celdaAncho: number;
  celdaAlto: number;
  margen: number;
  /** Veces que se parte cada lado por la mitad. */
  detalle: number;
}

export const AMPLIO: Medidas = { celdaAncho: 150, celdaAlto: 136, margen: 38, detalle: 4 };
export const ESTRECHO: Medidas = { celdaAncho: 60, celdaAlto: 80, margen: 14, detalle: 3 };

export interface Lado {
  camino: string;
  /** El segundo es null en la costa. */
  territorios: readonly [TerritorioId, TerritorioId | null];
}

export interface Geometria {
  ancho: number;
  alto: number;
  contornos: Record<TerritorioId, string>;
  centros: Record<TerritorioId, Punto>;
  costa: string;
  lados: readonly Lado[];
  caminos: readonly { entre: readonly [TerritorioId, TerritorioId]; camino: string }[];
}

const COLUMNAS = 6;
const FILAS = 4;

/** Número fijo entre -1 y 1 para cada semilla. */
function azar(semilla: number): number {
  let n = Math.imul(semilla ^ 0x5bd1e995, 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n ^= n >>> 13;
  return ((n >>> 0) / 0xffffffff) * 2 - 1;
}

const redondear = (n: number) => Math.round(n * 10) / 10;
const trazar = (puntos: readonly Punto[]) =>
  puntos.map(([x, y], i) => `${i ? 'L' : 'M'}${redondear(x)} ${redondear(y)}`).join('');

function vertice(m: Medidas, columna: number, fila: number): Punto {
  let x = m.margen + columna * m.celdaAncho;
  let y = m.margen + fila * m.celdaAlto;
  // El cruce del centro no se mueve: ahí se tocan los cuatro territorios que se comunican.
  if (columna === 3 && fila === 2) return [x, y];
  const semilla = columna * 31 + fila * 977;
  const enCostaX = columna === 0 || columna === COLUMNAS;
  const enCostaY = fila === 0 || fila === FILAS;
  x += azar(semilla + 1) * m.celdaAncho * (enCostaX ? 0.07 : 0.15);
  y += azar(semilla + 2) * m.celdaAlto * (enCostaY ? 0.07 : 0.13);
  if (enCostaX && enCostaY) {
    x += (columna === 0 ? 1 : -1) * m.celdaAncho * 0.16;
    y += (fila === 0 ? 1 : -1) * m.celdaAlto * 0.16;
  }
  return [x, y];
}

function quebrar(a: Punto, b: Punto, veces: number, amplitud: number, semilla: number): Punto[] {
  if (veces === 0) return [a, b];
  const d = azar(semilla) * amplitud;
  const medio: Punto = [
    (a[0] + b[0]) / 2 - (b[1] - a[1]) * d,
    (a[1] + b[1]) / 2 + (b[0] - a[0]) * d,
  ];
  return [
    ...quebrar(a, medio, veces - 1, amplitud, semilla * 2 + 1),
    ...quebrar(medio, b, veces - 1, amplitud, semilla * 2 + 2).slice(1),
  ];
}

function calcular(m: Medidas): Geometria {
  const porCelda = new Map<string, TerritorioId>(
    TERRITORIO_IDS.map((id) => [`${MAPA[id].columna},${MAPA[id].fila}`, id]),
  );
  const celda = (columna: number, fila: number) => porCelda.get(`${columna},${fila}`) ?? null;

  const lados: Lado[] = [];
  const horizontales = new Map<string, Punto[]>();
  const verticales = new Map<string, Punto[]>();

  const anadir = (puntos: Punto[], uno: TerritorioId | null, otro: TerritorioId | null) => {
    const primero = uno ?? otro;
    if (primero) lados.push({ camino: trazar(puntos), territorios: [primero, uno && otro] });
  };

  for (let f = 0; f <= FILAS; f++) {
    for (let c = 0; c < COLUMNAS; c++) {
      const amplitud = f === 0 || f === FILAS ? 0.2 : 0.15;
      const puntos = quebrar(
        vertice(m, c, f),
        vertice(m, c + 1, f),
        m.detalle,
        amplitud,
        c * 53 + f * 7 + 3,
      );
      horizontales.set(`${c},${f}`, puntos);
      anadir(puntos, celda(c, f - 1), celda(c, f));
    }
  }
  for (let f = 0; f < FILAS; f++) {
    for (let c = 0; c <= COLUMNAS; c++) {
      const amplitud = c === 0 || c === COLUMNAS ? 0.2 : 0.15;
      const puntos = quebrar(
        vertice(m, c, f),
        vertice(m, c, f + 1),
        m.detalle,
        amplitud,
        c * 71 + f * 13 + 811,
      );
      verticales.set(`${c},${f}`, puntos);
      anadir(puntos, celda(c - 1, f), celda(c, f));
    }
  }

  const contornos = {} as Record<TerritorioId, string>;
  const centros = {} as Record<TerritorioId, Punto>;
  for (const id of TERRITORIO_IDS) {
    const { columna: c, fila: f } = MAPA[id];
    const lado = (mapa: Map<string, Punto[]>, clave: string) => mapa.get(clave) ?? [];
    contornos[id] = `${trazar([
      ...lado(horizontales, `${c},${f}`),
      ...lado(verticales, `${c + 1},${f}`).slice(1),
      ...lado(horizontales, `${c},${f + 1}`).toReversed().slice(1),
      ...lado(verticales, `${c},${f}`).toReversed().slice(1, -1),
    ])}Z`;
    const esquinas = [
      vertice(m, c, f),
      vertice(m, c + 1, f),
      vertice(m, c, f + 1),
      vertice(m, c + 1, f + 1),
    ];
    centros[id] = [
      esquinas.reduce((s, p) => s + p[0], 0) / 4,
      esquinas.reduce((s, p) => s + p[1], 0) / 4,
    ];
  }

  const rodear: Punto[] = [];
  for (let c = 0; c < COLUMNAS; c++) rodear.push(...(horizontales.get(`${c},0`) ?? []));
  for (let f = 0; f < FILAS; f++) rodear.push(...(verticales.get(`${COLUMNAS},${f}`) ?? []));
  for (let c = COLUMNAS - 1; c >= 0; c--)
    rodear.push(...(horizontales.get(`${c},${FILAS}`) ?? []).toReversed());
  for (let f = FILAS - 1; f >= 0; f--)
    rodear.push(...(verticales.get(`0,${f}`) ?? []).toReversed());

  const caminos = CONEXIONES.map(([a, b], i) => {
    const [x1, y1] = centros[a];
    const [x2, y2] = centros[b];
    const diagonal = MAPA[a].columna !== MAPA[b].columna && MAPA[a].fila !== MAPA[b].fila;
    // Las diagonales pasan justo por el cruce del centro.
    const [mx, my] = diagonal ? vertice(m, 3, 2) : [(x1 + x2) / 2, (y1 + y2) / 2];
    const curva = diagonal ? 0 : azar(i + 400) * 0.14;
    const qx = mx - (y2 - y1) * curva;
    const qy = my + (x2 - x1) * curva;
    const camino = diagonal
      ? trazar([centros[a], [mx, my], centros[b]])
      : `M${redondear(x1)} ${redondear(y1)}Q${redondear(qx)} ${redondear(qy)} ${redondear(x2)} ${redondear(y2)}`;
    return { entre: [a, b] as const, camino };
  });

  return {
    ancho: m.celdaAncho * COLUMNAS + m.margen * 2,
    alto: m.celdaAlto * FILAS + m.margen * 2,
    contornos,
    centros,
    costa: `${trazar(rodear)}Z`,
    lados,
    caminos,
  };
}

export const GEOMETRIA_AMPLIA = calcular(AMPLIO);
export const GEOMETRIA_ESTRECHA = calcular(ESTRECHO);

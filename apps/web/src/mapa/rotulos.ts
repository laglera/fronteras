import {
  CONTINENTES,
  CONTINENTE_IDS,
  TERRITORIO_IDS,
  type ContinenteId,
  type TerritorioId,
} from '@fronteras/shared';
import { etiquetaDe, FRONTERAS_CERRADAS, SITIOS_CONTINENTES, TERRITORIOS, type NombrePais, type Punto } from './datos';

/** Medidas en píxeles de los rótulos de cerca. */
const ANCHO_LETRA_PAIS = 8.2;
const ALTO_PAIS = 20;
const ANCHO_LETRA_TERRITORIO = 9.5;
const ALTO_TERRITORIO = 38;
/** Tamaño aparente, en píxeles, desde el que un país merece rótulo. */
const TAMANO_MINIMO = 17;

export interface Caja {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const chocan = (a: Caja, b: Caja) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

export type Nivel = 'lejos' | 'medio' | 'cerca';

/** Dónde va el nombre de un territorio respecto a su pastilla, de más a menos natural. */
export const LADOS = ['abajo', 'arriba', 'derecha', 'izquierda'] as const;
export type Lado = (typeof LADOS)[number];
/** De la pastilla al nombre que lleva a un lado: caben dos cifras y el símbolo. */
const APARTE = 30;

/** Lo que ocupan en pantalla la pastilla de un territorio y su nombre. */
export function cajasDe(
  id: TerritorioId,
  nivel: Nivel,
  [x, y]: Punto,
  cifras = 1,
  lado: Lado = 'abajo',
): { pastilla: Caja; nombre: Caja | null } {
  const { lineas } = TERRITORIOS[id];
  const [mitadAncho, mitadAlto] = {
    lejos: [12 + cifras * 4, 11],
    medio: [16 + cifras * 5.5, 15],
    cerca: [16 + cifras * 5.5, 19],
  }[nivel] as [number, number];
  const pastilla = {
    x1: x - mitadAncho,
    x2: x + mitadAncho,
    y1: y - mitadAlto,
    y2: y + mitadAlto,
  };
  if (nivel === 'lejos') return { pastilla, nombre: null };
  if (nivel === 'cerca') {
    const ancho = 34 + lineas.join(' ').length * ANCHO_LETRA_TERRITORIO;
    return { pastilla, nombre: { x1: x, x2: x + ancho, y1: y - 18, y2: y + 18 } };
  }
  const letras = Math.max(...lineas.map((l) => l.length)) * 3.7;
  const alto = lineas.length * 15;
  const enMedio = { x1: x - letras, x2: x + letras };
  const alLado = { y1: y - alto / 2, y2: y + alto / 2 };
  const nombre = {
    abajo: { ...enMedio, y1: y + 18, y2: y + 14 + alto },
    arriba: { ...enMedio, y1: y - 16 - alto, y2: y - 18 },
    derecha: { ...alLado, x1: x + APARTE, x2: x + APARTE + 2 * letras },
    izquierda: { ...alLado, x1: x - APARTE - 2 * letras, x2: x - APARTE },
  }[lado];
  return { pastilla, nombre };
}

/**
 * En qué lado de su pastilla cabe el nombre de cada territorio sin pisar a otro. Los que no están
 * enseñan solo sus tropas. Se colocan en el orden recibido.
 */
export function nombresQueCaben(
  orden: readonly TerritorioId[],
  escala: number,
): ReadonlyMap<TerritorioId, Lado> {
  const cajas = orden.map((id) => {
    const [x, y] = etiquetaDe(id, false).map((n) => n * escala) as [number, number];
    return { id, centro: [x, y] as Punto, pastilla: cajasDe(id, 'medio', [x, y]).pastilla };
  });
  const sitios = new Map<TerritorioId, Lado>();
  const puestos: Caja[] = [];
  const triangulos = FRONTERAS_CERRADAS.flatMap(({ puntos }) =>
    puntos.map(([x, y]) => ({
      x1: x * escala - 7,
      x2: x * escala + 7,
      y1: y * escala - 6,
      y2: y * escala + 5,
    })),
  );
  // Primero, todos los que caben debajo. Después, los demás donde quepan. Tapar una frontera cerrada,
  // solo si no hay otro sitio.
  for (const [lados, evitar] of [
    [LADOS.slice(0, 1), triangulos],
    [LADOS.slice(1), triangulos],
    [LADOS, []],
  ] as const)
    for (const { id, centro } of cajas)
      for (const lado of lados) {
        if (sitios.has(id)) break;
        const nombre = cajasDe(id, 'medio', centro, 1, lado).nombre!;
        const libre =
          !evitar.some((t) => chocan(t, nombre)) &&
          cajas.every((o) => o.id === id || !chocan(o.pastilla, nombre)) &&
          puestos.every((otro) => !chocan(otro, nombre));
        if (!libre) continue;
        sitios.set(id, lado);
        puestos.push(nombre);
      }
  return sitios;
}

/** Dónde se rotula cada continente sin pisar a ningún territorio. Los que no caben no están. */
export function colocarContinentes(
  nivel: Nivel,
  escala: number,
  conNombre: ReadonlyMap<TerritorioId, Lado>,
): ReadonlyMap<ContinenteId, Punto> {
  const ocupadas = TERRITORIO_IDS.flatMap((id) => {
    const [x, y] = etiquetaDe(id, nivel === 'cerca').map((n) => n * escala) as [number, number];
    const lado = conNombre.get(id);
    const { pastilla, nombre } = cajasDe(id, nivel, [x, y], 1, lado);
    return nombre && (lado || nivel === 'cerca') ? [pastilla, nombre] : [pastilla];
  });
  const letra = nivel === 'lejos' ? 7.6 : 11.6;
  return new Map(
    CONTINENTE_IDS.flatMap((id) => {
      const mitad = (CONTINENTES[id].nombre.length * letra) / 2 + (nivel === 'lejos' ? 6 : 12);
      const punto = SITIOS_CONTINENTES[id].find(([px, py]) => {
        const [x, y] = [px * escala, py * escala];
        const caja = { x1: x - mitad, x2: x + mitad, y1: y - 9, y2: y + 9 };
        return !ocupadas.some((otra) => chocan(caja, otra));
      });
      return punto ? [[id, punto] as const] : [];
    }),
  );
}

export interface RotuloPais {
  nombre: string;
  punto: Punto;
}

/**
 * Qué países se rotulan a una escala y dónde. Mandan los rótulos de los territorios y después los
 * países más grandes; si uno no cabe en su sitio, se prueba un poco más arriba o más abajo.
 */
export function colocarPaises(nombres: readonly NombrePais[], escala: number): RotuloPais[] {
  const ocupadas: Caja[] = TERRITORIO_IDS.map((id) => {
    const [x, y] = etiquetaDe(id, true);
    const letras = TERRITORIOS[id].lineas.join(' ').length;
    return {
      x1: x * escala - 24,
      x2: x * escala + 34 + letras * ANCHO_LETRA_TERRITORIO,
      y1: y * escala - ALTO_TERRITORIO / 2,
      y2: y * escala + ALTO_TERRITORIO / 2,
    };
  });
  const puestos: RotuloPais[] = [];
  for (const [nombre, x, y, superficie] of nombres) {
    const lado = Math.sqrt(superficie) * escala;
    if (lado < TAMANO_MINIMO) continue;
    const mitad = (nombre.length * ANCHO_LETRA_PAIS) / 2 + 5;
    const paso = Math.min(lado * 0.3, 34);
    for (const salto of [0, paso, -paso]) {
      const cy = y * escala + salto;
      const caja = {
        x1: x * escala - mitad,
        x2: x * escala + mitad,
        y1: cy - ALTO_PAIS / 2,
        y2: cy + ALTO_PAIS / 2,
      };
      if (ocupadas.some((o) => chocan(o, caja))) continue;
      ocupadas.push(caja);
      puestos.push({ nombre, punto: [x, cy / escala] });
      break;
    }
  }
  return puestos;
}

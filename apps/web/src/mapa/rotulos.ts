import { TERRITORIO_IDS, type TerritorioId } from '@fronteras/shared';
import { etiquetaDe, TERRITORIOS, type NombrePais, type Punto } from './datos';

/** Medidas en píxeles de los rótulos de cerca. */
const ANCHO_LETRA_PAIS = 8.2;
const ALTO_PAIS = 20;
const ANCHO_LETRA_TERRITORIO = 9.5;
const ALTO_TERRITORIO = 38;
/** Tamaño aparente, en píxeles, desde el que un país merece rótulo. */
const TAMANO_MINIMO = 17;

interface Caja {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const chocan = (a: Caja, b: Caja) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/**
 * Territorios cuyo nombre cabe bajo su pastilla sin pisar a otro. Los demás enseñan solo sus tropas.
 * Se colocan en el orden recibido.
 */
export function nombresQueCaben(
  orden: readonly TerritorioId[],
  escala: number,
): ReadonlySet<TerritorioId> {
  const cajas = orden.map((id) => {
    const [x, y] = etiquetaDe(id, false).map((n) => n * escala) as [number, number];
    const { lineas } = TERRITORIOS[id];
    const mitad = Math.max(...lineas.map((l) => l.length)) * 3.7;
    const pastilla: Caja = { x1: x - 21, x2: x + 21, y1: y - 14, y2: y + 14 };
    const nombre: Caja = {
      x1: x - mitad,
      x2: x + mitad,
      y1: y + 18,
      y2: y + 14 + lineas.length * 15,
    };
    return { id, pastilla, nombre };
  });
  const puestos: typeof cajas = [];
  for (const c of cajas) {
    const libre =
      cajas.every((o) => o === c || !chocan(o.pastilla, c.nombre)) &&
      puestos.every((o) => !chocan(o.nombre, c.nombre));
    if (libre) puestos.push(c);
  }
  return new Set(puestos.map((c) => c.id));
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

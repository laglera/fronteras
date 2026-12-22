import type { TerritorioId } from '@fronteras/shared';
import type { Punto } from './datos';
import { chocan, type Caja } from './rotulos';

/** Una etiqueta que hay que poner junto a la pastilla de un territorio, en píxeles. */
export interface Peticion {
  id: TerritorioId;
  ancho: number;
  alto: number;
}

/** Todo lo que se ve en la pantalla y no conviene tapar. */
export interface Escena {
  pastillas: ReadonlyMap<TerritorioId, Caja>;
  /** Nombres de los territorios que intervienen. Si no cabe todo, se tapan y se callan. */
  nombres: ReadonlyMap<TerritorioId, Caja>;
  /** Botones que flotan sobre el mapa. */
  botones: readonly Caja[];
  /** Hueco que dejan las barras. */
  marco: Caja;
}

export const ALTO_ETIQUETA = 26;
export const anchoEtiqueta = (texto: string) => Math.round(texto.length * 7.6 + 20);

const AIRE = 5;
const LEJOS = 22;
/** Más cerca que esto de otra pastilla, no se sabe de cuál es la etiqueta. */
const VECINDAD = 10;

const solape = (a: Caja, b: Caja) =>
  chocan(a, b)
    ? (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * (Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
    : 0;

/** Lo que cuesta tapar algo: rozarlo ya es malo, y cuanto más, peor. */
const tapar = (partes: readonly number[]) =>
  partes.reduce((suma, parte) => suma + (parte > 0 ? 10 + 60 * parte : 0), 0);

export const cajaDe = ({ ancho, alto }: Peticion, [x, y]: Punto): Caja => ({
  x1: x - ancho / 2,
  x2: x + ancho / 2,
  y1: y - alto / 2,
  y2: y + alto / 2,
});

/** Centros posibles de una etiqueta junto a su pastilla, de más a menos natural. */
function sitios(
  { ancho, alto }: Peticion,
  pastilla: Caja,
  nombre: Caja | undefined,
  marco: Caja,
): Punto[] {
  const cx = (pastilla.x1 + pastilla.x2) / 2;
  const cy = (pastilla.y1 + pastilla.y2) / 2;
  const arriba = pastilla.y1 - AIRE - alto / 2;
  const abajo = pastilla.y2 + AIRE + alto / 2;
  const bajoNombre = nombre ? Math.max(abajo, nombre.y2 + 2 + alto / 2) : abajo;
  const derecha = pastilla.x2 + AIRE + ancho / 2;
  const izquierda = pastilla.x1 - AIRE - ancho / 2;
  // Sin salirse por los lados si basta con correrla.
  const dentro = (x: number) => Math.min(Math.max(x, marco.x1 + ancho / 2), marco.x2 - ancho / 2);
  const corridas = [0, 0.18, -0.18, 0.36, -0.36, 0.52, -0.52].map((parte) =>
    Math.abs(dentro(cx) - cx) < ancho * 0.55 ? dentro(cx + parte * ancho) : cx + parte * ancho,
  );
  return [
    ...[arriba, bajoNombre, abajo].flatMap((y) => corridas.map((x): Punto => [x, y])),
    ...[cy, cy - alto * 0.6, cy + alto * 0.6].flatMap((y): Punto[] => [
      [derecha, y],
      [izquierda, y],
    ]),
    // Con todo ocupado alrededor, algo más lejos.
    ...[arriba - LEJOS, abajo + LEJOS].flatMap((y) => corridas.map((x): Punto => [x, y])),
  ];
}

/**
 * Coloca las etiquetas para que no se pisen ni tapen el número de tropas de nadie. Prueba todas las
 * combinaciones, que son pocas: un territorio no tiene más de 5 vecinos.
 */
export function colocarEtiquetas(
  peticiones: readonly Peticion[],
  escena: Escena,
): ReadonlyMap<TerritorioId, Punto> {
  const { marco } = escena;
  const opciones = peticiones.map((peticion) => {
    const area = peticion.ancho * peticion.alto;
    const candidatos = sitios(
      peticion,
      escena.pastillas.get(peticion.id)!,
      escena.nombres.get(peticion.id),
      marco,
    ).map((centro, orden) => {
      const caja = cajaDe(peticion, centro);
      const suma = (cajas: Iterable<Caja>) => {
        let total = 0;
        for (const otra of cajas) total += solape(caja, otra);
        return total / area;
      };
      const ajenas = [...escena.pastillas]
        .filter(([id]) => id !== peticion.id)
        .map(([, c]) => ({
          x1: c.x1 - VECINDAD,
          x2: c.x2 + VECINDAD,
          y1: c.y1 - VECINDAD,
          y2: c.y2 + VECINDAD,
        }));
      const fuera = 1 - solape(caja, marco) / area;
      const coste =
        tapar([...escena.pastillas.values()].map((otra) => solape(caja, otra) / area)) +
        4 * suma(ajenas) +
        80 * fuera +
        30 * suma(escena.botones) +
        4 * suma(escena.nombres.values()) +
        orden * 0.02;
      return { centro, caja, coste, area };
    });
    return { id: peticion.id, candidatos: candidatos.sort((a, b) => a.coste - b.coste) };
  });

  let mejor: Punto[] = opciones.map((o) => o.candidatos[0]!.centro);
  let menor = Infinity;
  const probar = (i: number, coste: number, puestas: { centro: Punto; caja: Caja }[]) => {
    if (coste >= menor) return;
    const siguiente = opciones[i];
    if (!siguiente) {
      menor = coste;
      mejor = puestas.map((p) => p.centro);
      return;
    }
    for (const c of siguiente.candidatos) {
      const choque = tapar(puestas.map((p) => solape(c.caja, p.caja) / c.area));
      probar(i + 1, coste + c.coste + choque, [...puestas, c]);
    }
  };
  probar(0, 0, []);
  return new Map(opciones.map((o, i) => [o.id, mejor[i]!]));
}

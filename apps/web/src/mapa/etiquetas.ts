import type { TerritorioId } from '@fronteras/shared';
import type { Punto } from './datos';
import { chocan, type Caja } from './rotulos';

/** En píxeles. */
export interface Tamano {
  ancho: number;
  alto: number;
}

/** Todo lo que se ve en la pantalla y no conviene tapar. */
export interface Escena {
  pastillas: ReadonlyMap<TerritorioId, Caja>;
  /** Nombres de los territorios. Si no cabe todo, se tapan y se callan. */
  nombres: ReadonlyMap<TerritorioId, Caja>;
  /** Botones que flotan sobre el mapa. */
  botones: readonly Caja[];
  /** Hueco que dejan las barras. */
  marco: Caja;
}

const AIRE = 5;
/** Distancias añadidas si no cabe pegada: entonces la une una línea a su pastilla. */
const LEJOS = [22, 46, 78, 120, 170] as const;

const solape = (a: Caja, b: Caja) =>
  chocan(a, b)
    ? (Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * (Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
    : 0;

/** Lo que cuesta tapar algo: rozarlo ya es malo, y cuanto más, peor. */
const tapar = (partes: readonly number[]) =>
  partes.reduce((suma, parte) => suma + (parte > 0 ? 10 + 60 * parte : 0), 0);

/** Lo que cuesta que una parte quede fuera de la pantalla. */
const salirse = (parte: number) => (parte > 0.001 ? 40 + 80 * parte : 0);

/** Lo que cuesta quedar tan cerca de algo ajeno que parezca suyo. */
const confundir = (solapes: readonly number[]) => 1.5 * solapes.filter((s) => s > 0).length;

/** Extremo de la línea que une una pastilla con su etiqueta, sin llegar a las esquinas. */
export function enganche([x, y]: Punto, caja: Caja): Punto {
  return [
    Math.min(Math.max(x, caja.x1 + 10), caja.x2 - 10),
    Math.min(Math.max(y, caja.y1 + 6), caja.y2 - 6),
  ];
}

/** Cuántas de las cajas atraviesa esa línea. */
function estorbos(pastilla: Caja, etiqueta: Caja, cajas: readonly Caja[]): number {
  const x = (pastilla.x1 + pastilla.x2) / 2;
  const y = (pastilla.y1 + pastilla.y2) / 2;
  const [u, v] = enganche([x, y], etiqueta);
  const pasos = [0.2, 0.35, 0.5, 0.65, 0.8].map((t) => [x + (u - x) * t, y + (v - y) * t] as const);
  return cajas.filter((c) =>
    pasos.some(([a, b]) => a > c.x1 && a < c.x2 && b > c.y1 && b < c.y2),
  ).length;
}

export const cajaDe = ({ ancho, alto }: Tamano, [x, y]: Punto): Caja => ({
  x1: x - ancho / 2,
  x2: x + ancho / 2,
  y1: y - alto / 2,
  y2: y + alto / 2,
});

/** Centros posibles de una etiqueta junto a su pastilla, de más a menos natural. */
function sitios(
  { ancho, alto }: Tamano,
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
    ...LEJOS.flatMap((d) => [
      ...[arriba - d, bajoNombre + d].flatMap((y) => corridas.map((x): Punto => [x, y])),
      ...[cy - alto, cy, cy + alto].flatMap((y): Punto[] => [
        [derecha + d, y],
        [izquierda - d, y],
      ]),
    ]),
  ];
}

/** Centro para un cuadro junto a la pastilla de un territorio, sin tapar las tropas de nadie. */
export function colocarJunto(id: TerritorioId, tamano: Tamano, escena: Escena): Punto {
  const { marco, botones } = escena;
  const area = tamano.ancho * tamano.alto;
  const pastilla = escena.pastillas.get(id)!;
  const ajenas = [...escena.pastillas].filter(([otro]) => otro !== id).map(([, c]) => c);
  const coste = (centro: Punto, orden: number) => {
    const caja = cajaDe(tamano, centro);
    const partes = (cajas: Iterable<Caja>) => [...cajas].map((otra) => solape(caja, otra) / area);
    return (
      tapar(partes(escena.pastillas.values())) +
      5 * estorbos(pastilla, caja, ajenas) +
      salirse(1 - solape(caja, marco) / area) +
      30 * suma(partes(botones)) +
      4 * suma(partes(escena.nombres.values())) +
      orden * 0.02
    );
  };
  const candidatos = sitios(tamano, pastilla, escena.nombres.get(id), marco);
  const costes = candidatos.map(coste);
  return candidatos[costes.indexOf(Math.min(...costes))]!;
}

/** Cada cuántos píxeles se prueba un sitio para el aviso. */
const REJILLA = 16;
/** Hueco que conviene dejar entre el aviso y la pastilla que señala. */
const AIRE_AVISO = 16;

const suma = (partes: readonly number[]) => partes.reduce((total, parte) => total + parte, 0);

/** Píxeles que separan dos cajas; 0 si se tocan. */
const separacion = (a: Caja, b: Caja) =>
  Math.hypot(
    Math.max(0, a.x1 - b.x2, b.x1 - a.x2),
    Math.max(0, a.y1 - b.y2, b.y1 - a.y2),
  );

/**
 * Sitio para un aviso junto a alguno de los territorios `activos`, sin tapar ninguno de los que
 * hay que ver. Devuelve también a cuál señala.
 */
export function colocarAviso(
  tamano: Tamano,
  activos: readonly TerritorioId[],
  { pastillas, nombres, botones, marco }: Escena,
  evitar: readonly TerritorioId[] = activos,
): { id: TerritorioId; centro: Punto } | null {
  const area = tamano.ancho * tamano.alto;
  const seVe = (id: TerritorioId) => solape(pastillas.get(id)!, marco) > 0;
  const dentro = activos.filter(seVe);
  const aLaVista = evitar.filter(seVe);
  const [mx, my] = [tamano.ancho / 2, tamano.alto / 2];
  let mejor: { id: TerritorioId; centro: Punto; coste: number } | null = null;
  for (let y = marco.y1 + my; y <= marco.y2 - my; y += REJILLA)
    for (let x = marco.x1 + mx; x <= marco.x2 - mx; x += REJILLA) {
      const caja = cajaDe(tamano, [x, y]);
      const partes = (cajas: Iterable<Caja>) => [...cajas].map((otra) => solape(caja, otra) / area);
      const tapados = partes(aLaVista.map((id) => pastillas.get(id)!)).filter((parte) => parte > 0);
      const coste =
        60 * tapados.length +
        tapar(partes(botones)) +
        10 * suma(partes(nombres.values())) +
        confundir(partes(nombres.values())) +
        3 * suma(partes(pastillas.values()));
      for (const id of dentro) {
        const total = coste + Math.abs(separacion(caja, pastillas.get(id)!) - AIRE_AVISO) / 40;
        if (!mejor || total < mejor.coste) mejor = { id, centro: [x, y], coste: total };
      }
    }
  return mejor && { id: mejor.id, centro: mejor.centro };
}

/** Lo que ocupa la rueda de un territorio. */
export interface PiezasRueda {
  radio: number;
  /** Lo que se pone a su lado. Si hace falta, la rueda se aparta para dejar sitio a lo fijo. */
  juntos: readonly (Tamano & { fijo?: boolean })[];
}

export interface SitioRueda {
  /** Entre dónde puede estar su centro sin salirse de la pantalla. */
  limites: Caja;
  /** No cabe todo entre las barras y pasa por encima de la de arriba. */
  encima: boolean;
  /** Hacia dónde queda su territorio, en grados, si la rueda ha tenido que apartarse de él. */
  punta: number | null;
  /** Centro de lo que va a su lado, respecto al de la rueda. */
  juntos: readonly Punto[];
}

/** Lo que mide el borde de la rueda por fuera de su radio. */
const BORDE_RUEDA = 2;
const HUECO_JUNTO = 8;
/** Con menos que esto, la rueda sigue estando sobre su territorio. */
const DESVIO_MINIMO = 6;

const acotar = (n: number, minimo: number, maximo: number) => Math.min(Math.max(n, minimo), maximo);

/**
 * Pone la rueda sobre su territorio. Cerca de un borde se desplaza entera hacia dentro: nunca se
 * parte ni cambia de forma.
 */
export function colocarRueda(
  [x, y]: Punto,
  { radio, juntos }: PiezasRueda,
  { botones, marco }: Pick<Escena, 'botones' | 'marco'>,
  /** Lo que conviene no tapar con lo que va a su lado: de dónde sale la orden. */
  aVer: readonly Caja[] = [],
): SitioRueda {
  const mitad = radio + BORDE_RUEDA;
  const sinSitio = marco.y2 - marco.y1 < 2 * mitad;
  const abajo = marco.y2 - mitad;
  const limites: Caja = {
    x1: marco.x1 + mitad,
    x2: Math.max(marco.x1 + mitad, marco.x2 - mitad),
    y1: sinSitio ? Math.max(abajo, mitad) : marco.y1 + mitad,
    y2: sinSitio ? Math.max(abajo, mitad) : abajo,
  };
  const cx = acotar(x, limites.x1, limites.x2);
  let cy = acotar(y, limites.y1, limites.y2);
  const fijo = juntos.find((t) => t.fijo);
  if (fijo && !sinSitio) {
    const falta = fijo.alto + HUECO_JUNTO;
    const aLosLados = Math.max(cx - marco.x1, marco.x2 - cx) - mitad >= fijo.ancho + HUECO_JUNTO;
    const [sobra, debajo] = [cy - limites.y1, limites.y2 - cy];
    if (!aLosLados && Math.max(sobra, debajo) < falta && sobra + debajo >= falta) {
      if (debajo >= sobra) limites.y2 -= falta;
      else limites.y1 += falta;
      cy = acotar(y, limites.y1, limites.y2);
    }
  }

  const aro = cajaDe({ ancho: 2 * mitad, alto: 2 * mitad }, [cx, cy]);
  /** La barra de arriba solo informa: se puede tapar un momento. La de abajo, no. */
  const pantalla: Caja = { ...marco, y1: 0 };
  const puestas: Caja[] = [aro];
  for (const tamano of juntos) {
    const { ancho, alto } = tamano;
    const enX = acotar(cx, marco.x1 + ancho / 2, marco.x2 - ancho / 2);
    const alturas = [cy, marco.y1 + alto / 2, marco.y2 - alto / 2];
    // Debajo, encima o a los lados, pegado a la rueda o a lo que ya está puesto.
    const candidatos = puestas.flatMap((c): Punto[] => [
      [enX, c.y2 + HUECO_JUNTO + alto / 2],
      [enX, c.y1 - HUECO_JUNTO - alto / 2],
      ...alturas.map((v): Punto => [c.x2 + HUECO_JUNTO + ancho / 2, v]),
      ...alturas.map((v): Punto => [c.x1 - HUECO_JUNTO - ancho / 2, v]),
    ]);
    const costes = candidatos.map((centro, orden) => {
      const caja = cajaDe(tamano, centro);
      const pisadas = (cajas: readonly Caja[]) => cajas.filter((otra) => chocan(caja, otra)).length;
      const fuera = (de: Caja) => 1 - solape(caja, de) / (ancho * alto);
      return (
        1000 * pisadas(puestas) +
        5000 * fuera(pantalla) +
        50 * fuera(marco) +
        10 * pisadas(aVer) +
        2 * pisadas(botones) +
        orden
      );
    });
    puestas.push(cajaDe(tamano, candidatos[costes.indexOf(Math.min(...costes))]!));
  }
  const encima = puestas.some((c) => c.y1 < marco.y1 - BORDE_RUEDA);

  return {
    limites,
    encima,
    punta:
      Math.hypot(x - cx, y - cy) > DESVIO_MINIMO
        ? (Math.atan2(y - cy, x - cx) * 180) / Math.PI
        : null,
    juntos: puestas
      .slice(1)
      .map((c): Punto => [(c.x1 + c.x2) / 2 - cx, (c.y1 + c.y2) / 2 - cy]),
  };
}

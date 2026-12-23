/*
 * El dibujo de la rueda: un anillo partido en sectores. En píxeles y con el centro en [0, 0].
 */

export type Lugar =
  | 'arriba'
  | 'derecha'
  | 'izquierda'
  | 'mitadDeArriba'
  | 'mitadDeAbajo'
  | 'cuartoIzquierdo'
  | 'cuartoDerecho'
  | 'entero';

interface Arco {
  /** En grados, desde la derecha y en el sentido de las agujas del reloj. */
  desde: number;
  hasta: number;
  /** Centro de su texto, en partes del radio. */
  texto: readonly [number, number];
}

export const ARCOS: Record<Lugar, Arco> = {
  arriba: { desde: 210, hasta: 330, texto: [0, -0.7] },
  derecha: { desde: 330, hasta: 450, texto: [0.49, 0.35] },
  izquierda: { desde: 90, hasta: 210, texto: [-0.49, 0.35] },
  mitadDeArriba: { desde: 180, hasta: 360, texto: [0, -0.7] },
  mitadDeAbajo: { desde: 0, hasta: 180, texto: [0, 0.67] },
  cuartoIzquierdo: { desde: 180, hasta: 270, texto: [-0.48, -0.48] },
  cuartoDerecho: { desde: 270, hasta: 360, texto: [0.48, -0.48] },
  // El texto, donde lo tiene la mitad de arriba: conquistar está siempre en el mismo sitio.
  entero: { desde: 0, hasta: 360, texto: [0, -0.7] },
};

export interface Medidas {
  radio: number;
  /** El del hueco del centro. */
  hueco: number;
  /** Lo que sobresale del centro la punta que señala el territorio, sin llegar a los textos. */
  punta: number;
}

/** El mismo círculo en todos los casos; en un móvil en horizontal, el que cabe entre las barras. */
export const medidasDe = (baja: boolean): Medidas =>
  baja ? { radio: 98, hueco: 36, punta: 9 } : { radio: 122, hueco: 44, punta: 13 };

/** Un punto del borde. Redondeado: los senos de los ángulos rectos no dan cero exacto. */
export function enCirculo(grados: number, radio: number): [number, number] {
  const angulo = (grados * Math.PI) / 180;
  const redondo = (n: number) => Math.round(n * 1000) / 1000 || 0;
  return [redondo(Math.cos(angulo) * radio), redondo(Math.sin(angulo) * radio)];
}

/** La caja más pequeña en la que cabe un sector. */
export function cajaDeSector(lugar: Lugar, { radio, hueco }: Medidas) {
  const { desde, hasta } = ARCOS[lugar];
  const rectos = [0, 90, 180, 270, 360, 450].filter((g) => g > desde && g < hasta);
  const puntos = [desde, ...rectos, hasta].flatMap((g) => [enCirculo(g, radio), enCirculo(g, hueco)]);
  const xs = puntos.map(([x]) => x);
  const ys = puntos.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, ancho: Math.max(...xs) - x, alto: Math.max(...ys) - y };
}

/** El contorno de un sector, medido desde la esquina de su caja. */
export function contornoDeSector(lugar: Lugar, medidas: Medidas): string {
  const { desde, hasta } = ARCOS[lugar];
  const { x, y } = cajaDeSector(lugar, medidas);
  const punto = (grados: number, radio: number) => {
    const [u, v] = enCirculo(grados, radio);
    return `${u - x} ${v - y}`;
  };
  const { radio, hueco } = medidas;
  const circulo = (r: number) =>
    `M${punto(0, r)}A${r} ${r} 0 0 1 ${punto(180, r)}A${r} ${r} 0 0 1 ${punto(360, r)}Z`;
  if (hasta - desde === 360) return circulo(radio) + circulo(hueco);
  return (
    `M${punto(desde, radio)}A${radio} ${radio} 0 0 1 ${punto(hasta, radio)}` +
    `L${punto(hasta, hueco)}A${hueco} ${hueco} 0 0 0 ${punto(desde, hueco)}Z`
  );
}

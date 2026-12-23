import { MAPA, type TerritorioId, type VistaPreviaCombate } from '@fronteras/shared';
import type { EtiquetaMapa } from '../mapa/Capas';
import { faltanTropas, pronombre, pronombreInicial } from '../textos';
import type { Plan } from './ordenes';

/** Desde este tanto por ciento. Más cerca de cara o cruz, «probable» engañaría. */
const PROBABLE = 60;

/** Mientras no sea seguro ni imposible, no se redondea hasta parecerlo. */
export const porcentaje = (p: VistaPreviaCombate) =>
  Math.min(99, Math.max(1, Math.round(p.probabilidadOcupacion * 100)));

/** Resumen de un ataque con todas las tropas disponibles, para ponerlo sobre el mapa. */
export function etiquetaAtaque(p: VistaPreviaCombate, destino: TerritorioId): EtiquetaMapa {
  switch (p.ocupacion) {
    case 'segura':
      return { texto: `${pronombreInicial(destino)} conquistas`, tono: 'bueno' };
    case 'imposible':
      return { texto: faltanTropas(p.tropasParaOcupacionSegura - p.enviadas), tono: 'malo' };
    case 'posible':
      return porcentaje(p) >= PROBABLE
        ? { texto: `Probable, ${porcentaje(p)} %`, tono: 'medio' }
        : { texto: `Arriesgado, ${porcentaje(p)} %`, tono: 'medio' };
  }
}

/** Qué pasaría con cada objetivo de un territorio, para ponerlo sobre el mapa. */
export const etiquetasDe = (planes: readonly Plan[]): ReadonlyMap<TerritorioId, EtiquetaMapa> =>
  new Map(
    planes.map(({ destino, alcance, reclutar, seguras, libres, previa }) => [
      destino,
      alcance === 'reclutando'
        ? { texto: `Reclutando ${reclutar}`, tono: 'medio' }
        : previa
          ? etiquetaAtaque(previa, destino)
          : { texto: faltanTropas(seguras - libres), tono: 'malo' },
    ]),
  );

/** Lo que pasará si se confirma el ataque, en una frase. */
export function fraseAtaque(p: VistaPreviaCombate, destino: TerritorioId): string {
  const { nombre } = MAPA[destino];
  const faltan = p.tropasParaOcupacionSegura - p.enviadas;
  if (p.ocupacion === 'segura') return `Conquistarás ${nombre}.`;
  if (p.ocupacion === 'posible')
    return `${porcentaje(p) >= PROBABLE ? 'Probable' : 'Arriesgado'}: ${porcentaje(p)} % de conquistar ${nombre}.`;
  if (p.victoria === 'imposible')
    return `Perderías: ${faltanTropas(faltan).toLowerCase()} para conquistar ${nombre}.`;
  return `${p.victoria === 'segura' ? 'Vencerías' : 'Podrías vencer'}, pero ${faltanTropas(faltan).toLowerCase()} para quedárte${pronombre(destino)}.`;
}

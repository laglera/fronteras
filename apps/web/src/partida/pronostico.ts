import {
  MAPA,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { EtiquetaMapa } from '../mapa/Capas';
import type { Consultas } from '../motor/consultas';
import { faltanTropas, pronombre, pronombreInicial } from '../textos';

const PROBABLE = 0.5;

/** Mientras no sea seguro ni imposible, no se redondea hasta parecerlo. */
const porcentaje = (p: VistaPreviaCombate) =>
  Math.min(99, Math.max(1, Math.round(p.probabilidadOcupacion * 100)));

/** Resumen de un ataque con todas las tropas disponibles, para ponerlo sobre el mapa. */
export function etiquetaAtaque(p: VistaPreviaCombate, destino: TerritorioId): EtiquetaMapa {
  switch (p.ocupacion) {
    case 'segura':
      return { texto: `${pronombreInicial(destino)} conquistas`, tono: 'bueno' };
    case 'imposible':
      return { texto: faltanTropas(p.tropasParaOcupacionSegura - p.enviadas), tono: 'malo' };
    case 'posible':
      return p.probabilidadOcupacion >= PROBABLE
        ? { texto: `Probable, ${porcentaje(p)} %`, tono: 'medio' }
        : { texto: `Arriesgado, ${porcentaje(p)} %`, tono: 'medio' };
  }
}

/** Etiqueta de cada objetivo posible desde un territorio. */
export function etiquetasDesde(
  consultas: Consultas,
  vista: VistaPartida,
  origen: TerritorioId,
  tropas: number,
  destinos: readonly TerritorioId[],
): ReadonlyMap<TerritorioId, EtiquetaMapa> {
  return new Map(
    destinos.flatMap((destino) => {
      const c = consultas.vistaPreviaCombate(vista, vista.yo, { origen, destino, tropas });
      return c.ok ? [[destino, etiquetaAtaque(c.previa, destino)] as const] : [];
    }),
  );
}

/** Lo que pasará si se confirma el ataque, en una frase. */
export function fraseAtaque(p: VistaPreviaCombate, destino: TerritorioId): string {
  const { nombre } = MAPA[destino];
  const faltan = p.tropasParaOcupacionSegura - p.enviadas;
  if (p.ocupacion === 'segura') return `Conquistarás ${nombre}.`;
  if (p.ocupacion === 'posible')
    return `${p.probabilidadOcupacion >= PROBABLE ? 'Probable' : 'Arriesgado'}: ${porcentaje(p)} % de conquistar ${nombre}.`;
  if (p.victoria === 'imposible')
    return `Perderías: ${faltanTropas(faltan).toLowerCase()} para conquistar ${nombre}.`;
  return `${p.victoria === 'segura' ? 'Vencerías' : 'Podrías vencer'}, pero ${faltanTropas(faltan).toLowerCase()} para quedárte${pronombre(destino)}.`;
}

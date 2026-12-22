import {
  MAPA,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { EtiquetaMapa } from '../mapa/Capas';
import type { Consultas } from '../motor/consultas';
import { faltanTropas, pronombre, pronombreInicial } from '../textos';

/** Desde este tanto por ciento. Más cerca de cara o cruz, «probable» engañaría. */
const PROBABLE = 60;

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
      return porcentaje(p) >= PROBABLE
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

/** Etiqueta de todo lo que se podría atacar desde un territorio con todas sus tropas libres. */
export function objetivosDe(consultas: Consultas, vista: VistaPartida, origen: TerritorioId) {
  const { atacar } = consultas.opcionesTerritorio(vista, vista.yo, origen);
  if (atacar.motivo) return undefined;
  const destinos = atacar.destinos.filter((d) => !d.motivo).map((d) => d.territorio);
  return etiquetasDesde(consultas, vista, origen, atacar.maximo, destinos);
}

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

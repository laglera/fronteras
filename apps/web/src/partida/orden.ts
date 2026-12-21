import type { TerritorioId } from '@fronteras/shared';

/** Orden que se está preparando desde el territorio seleccionado. */
export interface Orden {
  tipo: 'reclutar' | 'fortificar' | 'mover' | 'atacar';
  destino: TerritorioId | null;
  /** null = el máximo posible */
  cantidad: number | null;
}

export const TIPOS_ORDEN = ['reclutar', 'fortificar', 'mover', 'atacar'] as const;

export const TITULO_ORDEN: Record<Orden['tipo'], string> = {
  reclutar: 'Reclutar',
  fortificar: 'Fortificar',
  mover: 'Mover',
  atacar: 'Atacar',
};

import { useSyncExternalStore } from 'react';
import { guardarSonido, leerSonido } from '../red/almacen';

/*
 * Si se oyen la música y los efectos, y a qué volumen. Se recuerda en este navegador.
 */

export interface Canal {
  encendido: boolean;
  /** De 0 a 1. */
  volumen: number;
}
export interface Preferencias {
  musica: Canal;
  efectos: Canal;
}

export const DE_SERIE: Preferencias = {
  musica: { encendido: true, volumen: 0.22 },
  efectos: { encendido: true, volumen: 0.5 },
};

function canalDe(dato: unknown, deSerie: Canal): Canal {
  const { encendido, volumen } = (dato ?? {}) as Partial<Record<keyof Canal, unknown>>;
  return {
    encendido: typeof encendido === 'boolean' ? encendido : deSerie.encendido,
    volumen:
      typeof volumen === 'number' && volumen >= 0 && volumen <= 1 ? volumen : deSerie.volumen,
  };
}

/** Lo guardado puede ser de otra versión o estar estropeado: lo que no valga queda como de serie. */
function interpretar(texto: string): Preferencias {
  try {
    const { musica, efectos } = (JSON.parse(texto) ?? {}) as Record<string, unknown>;
    return { musica: canalDe(musica, DE_SERIE.musica), efectos: canalDe(efectos, DE_SERIE.efectos) };
  } catch {
    return DE_SERIE;
  }
}

let leido = { texto: '', preferencias: DE_SERIE };
export function preferencias(): Preferencias {
  const texto = leerSonido();
  if (texto !== leido.texto) leido = { texto, preferencias: texto ? interpretar(texto) : DE_SERIE };
  return leido.preferencias;
}

const oyentes = new Set<() => void>();
export function alCambiarPreferencias(avisar: () => void): () => void {
  oyentes.add(avisar);
  return () => void oyentes.delete(avisar);
}

export function cambiarCanal(canal: keyof Preferencias, cambios: Partial<Canal>): void {
  const antes = preferencias();
  guardarSonido(JSON.stringify({ ...antes, [canal]: { ...antes[canal], ...cambios } }));
  for (const avisar of oyentes) avisar();
}

export const usePreferencias = () => useSyncExternalStore(alCambiarPreferencias, preferencias);
export const seOye = ({ encendido, volumen }: Canal) => encendido && volumen > 0;

import { BALANCE } from '@fronteras/shared';
import { useSyncExternalStore } from 'react';
import { guardarAvisos, leerAvisos } from '../red/almacen';
import type { Paso } from './pasos';

/*
 * Avisos de la primera partida: uno por paso, hasta que se hace lo que dice o se cierra.
 */

const { territoriosParaGanar, rondas } = BALANCE.partida;

interface AvisoPaso {
  /** Para qué se juega: solo en el primero. */
  objetivo?: string;
  titulo: string;
  texto: string;
}

export const AVISOS: Record<Paso, AvisoPaso> = {
  reclutar: {
    objetivo: `Ganas con ${territoriosParaGanar} territorios o con más puntos tras ${rondas} rondas.`,
    titulo: 'Toca uno de tus territorios',
    texto: 'Cada toque suma una tropa.',
  },
  atacar: {
    titulo: 'Toca desde dónde atacas',
    texto: 'Luego toca a quién. Antes de confirmar verás si te lo quedas.',
  },
  mover: {
    titulo: 'Toca de dónde salen las tropas',
    texto: 'Luego toca adónde van: mejor donde haya enemigos al lado.',
  },
};

const oyentes = new Set<() => void>();
function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  return () => void oyentes.delete(alCambiar);
}
function guardar(vistos: string) {
  guardarAvisos(vistos);
  for (const avisar of oyentes) avisar();
}

export function darPorVisto(paso: Paso): void {
  const vistos = leerAvisos().split(',').filter(Boolean);
  if (!vistos.includes(paso)) guardar([...vistos, paso].join());
}
export const repetirAvisos = () => guardar('');

export const useAvisoVisto = (paso: Paso) =>
  useSyncExternalStore(suscribir, leerAvisos).split(',').includes(paso);

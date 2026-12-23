import { BALANCE } from '@fronteras/shared';
import { useSyncExternalStore } from 'react';
import { guardarAvisos, leerAvisos } from '../red/almacen';

/*
 * Aviso de la primera partida. Está hasta que se hace lo que dice o se cierra.
 */

const { territoriosParaGanar, rondas } = BALANCE.partida;

export const AVISO = {
  objetivo: `Ganas con ${territoriosParaGanar} territorios o si tienes más que nadie tras ${rondas} rondas.`,
  titulo: 'Toca un territorio que brille',
  texto: 'Conquistarlo cuesta sus tropas más\u00a01.',
} as const;

const VISTO = 'ordenes';

const oyentes = new Set<() => void>();
function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  return () => void oyentes.delete(alCambiar);
}
function guardar(vistos: string) {
  guardarAvisos(vistos);
  for (const avisar of oyentes) avisar();
}

export const darPorVisto = () => guardar(VISTO);
export const repetirAviso = () => guardar('');

export const useAvisoVisto = () => useSyncExternalStore(suscribir, leerAvisos) === VISTO;

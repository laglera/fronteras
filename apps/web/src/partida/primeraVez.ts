import { BALANCE, segunJugadores, territoriosParaGanar } from '@fronteras/shared';
import { useSyncExternalStore } from 'react';
import { guardarAvisos, leerAvisos } from '../red/almacen';
import { SIN_ATAQUES } from '../textos';

/*
 * Avisos de la primera partida: uno para la ronda sin ataques y otro para la primera conquista. Cada
 * uno está hasta que se hace lo que dice o se cierra.
 */

/** Se guarda el último visto: quien ha visto el de atacar no necesita el otro. */
export type AvisoInicial = 'preparar' | 'atacar';
const GUARDADO: Record<AvisoInicial, string> = { preparar: 'preparar', atacar: 'ordenes' };

export function textoAviso(cual: AvisoInicial, jugadores: number) {
  const objetivo = `Ganas con ${territoriosParaGanar(jugadores)} territorios o si tienes más que nadie tras ${BALANCE.partida.rondas} rondas.`;
  const alEmpezar = BALANCE.inicio.tropas[segunJugadores(jugadores)];
  return cual === 'preparar'
    ? {
        objetivo,
        titulo: 'Prepara tus fronteras',
        texto: `${SIN_ATAQUES} Refuerza los que tienen rivales al lado: con ${alEmpezar} tropas, un territorio cae con ${alEmpezar + BALANCE.partida.guarnicion}.`,
      }
    : {
        objetivo,
        titulo: 'Toca un territorio que brille',
        texto: 'Verás lo que cuesta conquistarlo y cuántas tropas puedes enviar.',
      };
}

const oyentes = new Set<() => void>();
function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  return () => void oyentes.delete(alCambiar);
}
function guardar(vistos: string) {
  guardarAvisos(vistos);
  for (const avisar of oyentes) avisar();
}

export const darPorVisto = (cual: AvisoInicial) => guardar(GUARDADO[cual]);
export const repetirAviso = () => guardar('');

export function useAvisoVisto(cual: AvisoInicial): boolean {
  const visto = useSyncExternalStore(suscribir, leerAvisos);
  return visto === GUARDADO.atacar || visto === GUARDADO[cual];
}

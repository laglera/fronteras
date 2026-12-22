import { BALANCE } from '@fronteras/shared';

/*
 * Frases de la pantalla que comprueban varias pruebas o que es probable que se reescriban. Solo la
 * parte que importa. Las de los ataques están en `pronostico.ts`.
 */

export const TEXTOS = {
  socio: (apodo: string) => new RegExp(`pacto con ${apodo}`, 'i'),
  sinAtaqueEnLaPrimeraRonda: /quien empieza no puede atacar en la primera ronda/i,
  /** Solo es verdad si no hay al lado nadie más a quien atacar. */
  soloSocios: /solo tienes al lado territorios de tus socios/i,
  /** Hay enemigos al lado, pero no con qué atacarlos. */
  sinTropasParaAtacar: /ya han actuado|no llegan a ningún enemigo|muy pocas tropas junto a enemigos/i,
  resumen: /Desde tu turno anterior/,
  marcadasDe: (n: number, tope: number) => `+${n} de ${tope} posibles`,
  reclutadasPorTiempo: /se han reclutado solas las tropas marcadas/i,
  /** Lo que se dice si el turno acaba y quedaban tropas marcadas. */
  sinReclutar: /sin reclutar/i,
  quedanPorReclutar: (n: number) => new RegExp(`^Puedes reclutar ${n} tropas?\\b`),
  /** Lo imprescindible de «Cómo se juega». */
  reglas: [
    new RegExp(`${BALANCE.partida.territoriosParaGanar} territorios`),
    new RegExp(`${BALANCE.partida.rondas} rondas`),
    new RegExp(`${BALANCE.turno.duracionMs / 1000} segundos`),
    /tropas suficientes para controlar a su población/,
  ],
} as const;

import { BALANCE } from '@fronteras/shared';

/*
 * Frases de la pantalla que comprueban varias pruebas o que es probable que se reescriban. Solo la
 * parte que importa. Las de los ataques están en `pronostico.ts`.
 */

export const TEXTOS = {
  socio: (apodo: string) => new RegExp(`pacto con ${apodo}`, 'i'),
  sinAtaqueEnLaPrimeraRonda: /quien empieza no puede atacar en la primera ronda/i,
  /** Hay enemigos al lado, pero no con qué atacarlos. */
  sinTropasParaAtacar: /al lado, pero sin tropas libres para atacar(la|lo|los)\.$/,
  resumen: /Desde tu turno anterior/,
  /** Lo imprescindible de «Cómo se juega». */
  reglas: [
    new RegExp(`${BALANCE.partida.territoriosParaGanar} territorios`),
    new RegExp(`${BALANCE.partida.rondas} rondas`),
    new RegExp(`${BALANCE.turno.duracionMs / 1000} segundos`),
    /tropas suficientes para controlar a su población/,
  ],
} as const;

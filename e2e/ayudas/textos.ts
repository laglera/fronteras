import { BALANCE, territoriosParaGanar } from '@fronteras/shared';

/*
 * Frases de la pantalla que comprueban varias pruebas o que es probable que se reescriban. Solo la
 * parte que importa. Las de las conquistas están en `conquistas.ts`.
 */

export const TEXTOS = {
  aliado: (apodo: string) => `Tienes una alianza con ${apodo}: no podéis atacaros.`,
  resumen: /Desde tu turno anterior/,
  /** Lo imprescindible de «Cómo se juega». */
  reglas: [
    new RegExp(`${territoriosParaGanar(4)} territorios`),
    new RegExp(`ronda ${BALANCE.partida.rondas}`),
    /En la primera ronda no se puede atacar/,
    /grande da \+2 por turno y cada pequeño, \+1/,
    /continente entero da/,
    /cuesta las tropas que haya allí más 3/,
    /se quedan siempre 3 tropas/,
  ],
} as const;

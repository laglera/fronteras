import { BALANCE } from '@fronteras/shared';

/*
 * Frases de la pantalla que comprueban varias pruebas o que es probable que se reescriban. Solo la
 * parte que importa. Las de las conquistas están en `conquistas.ts`.
 */

export const TEXTOS = {
  aliado: (apodo: string) => `Tienes una alianza con ${apodo}: no podéis atacaros.`,
  resumen: /Desde tu turno anterior/,
  /** Lo imprescindible de «Cómo se juega». */
  reglas: [
    new RegExp(`${BALANCE.partida.territoriosParaGanar} territorios`),
    new RegExp(`ronda ${BALANCE.partida.rondas}`),
    new RegExp(`cada ${BALANCE.turno.terrenoPorTropa} puntos dan 1 tropa`),
    /continente entero da/,
    /cuesta las tropas que haya allí más 1/,
    /siempre al menos 1 tropa/,
  ],
} as const;

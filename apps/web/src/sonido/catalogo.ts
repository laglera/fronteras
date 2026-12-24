/*
 * Los archivos de sonido y lo que hay que saber de ellos. Los créditos están en `CREDITOS.md` y en
 * el juego.
 */

export const EFECTOS = [
  'tocar',
  'reforzar',
  'mover',
  'conquistar',
  'perder',
  'tu-turno',
  'tiempo',
  'propuesta',
  'alianza',
  'traicion',
  'continente',
  'victoria',
  'derrota',
] as const;
export type Efecto = (typeof EFECTOS)[number];

/** Las dos capas del mismo tema: suenan siempre a la vez, la segunda casi siempre a volumen 0. */
export const CAPAS = ['musica-base', 'musica-tension'] as const;
export type Capa = (typeof CAPAS)[number];

/**
 * Cada cuánto empieza una vuelta: 48 compases de 4 a 74 pulsos por minuto. Los archivos duran unos
 * segundos más, con la cola del último acorde, que suena sobre el principio de la vuelta siguiente.
 */
export const VUELTA_S = (48 * 4 * 60) / 74;

const archivos = import.meta.glob<string>('./archivos/*.mp3', {
  eager: true,
  import: 'default',
  query: '?url',
});
export const urlDe = (nombre: Efecto | Capa): string => archivos[`./archivos/${nombre}.mp3`]!;

/** Si pasan varias cosas a la vez, suena la que más importa. */
const IMPORTANCIA: Partial<Record<Efecto, number>> = {
  victoria: 6,
  derrota: 6,
  traicion: 5,
  continente: 4,
  alianza: 3,
  conquistar: 2,
  perder: 2,
};
export const importancia = (efecto: Efecto): number => IMPORTANCIA[efecto] ?? 1;

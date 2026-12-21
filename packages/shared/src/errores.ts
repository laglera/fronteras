import { z } from 'zod';

/** Motivos por los que el motor rechaza una acción o una operación. */
export const CODIGOS_MOTOR = [
  'partidaTerminada',
  'jugadorDesconocido',
  'jugadorEliminado',
  'noEsTuTurno',
  'territorioAjeno',
  'territorioPropio',
  'noSonVecinos',
  'territorioCerrado',
  'tropasInsuficientes',
  'cantidadInvalida',
  'oroInsuficiente',
  'sinSuministro',
  'limiteReclutamiento',
  'poblacionInsuficiente',
  'fortificacionMaxima',
  'ataqueProhibidoPrimeraRonda',
  'pactoVigente',
  'pactosNoDisponibles',
  'pactosVetados',
  'limitePactos',
  'pactoDuplicado',
  'propuestaDuplicada',
  'propuestaDesconocida',
  'pactoDesconocido',
  'pactoYaCancelado',
] as const;

/** Motivos propios de las salas y la conexión. */
export const CODIGOS_SERVIDOR = [
  'mensajeInvalido',
  'mensajeDemasiadoGrande',
  'demasiadosMensajes',
  'salaInexistente',
  'salaLlena',
  'partidaEmpezada',
  'partidaNoEmpezada',
  'noEstasEnLaSala',
  'tokenInvalido',
  'noEresAnfitrion',
  'faltanJugadores',
  'versionAntigua',
  'noEncontrado',
  'errorInterno',
] as const;

export type CodigoMotor = (typeof CODIGOS_MOTOR)[number];
export type CodigoServidor = (typeof CODIGOS_SERVIDOR)[number];

export const esquemaCodigoError = z.enum([...CODIGOS_MOTOR, ...CODIGOS_SERVIDOR]);
export type CodigoError = z.infer<typeof esquemaCodigoError>;

/** `mensaje` está en español y se puede enseñar tal cual. */
export interface ErrorMotor {
  codigo: CodigoMotor;
  mensaje: string;
}

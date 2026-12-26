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
  'rondaSinAtaques',
  'tropasInsuficientes',
  'cantidadInvalida',
  'sinTropasNuevas',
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
  'demasiadasPartidas',
  'servidorLleno',
  'sinPlazasHoy',
  'errorInterno',
] as const;

export type CodigoMotor = (typeof CODIGOS_MOTOR)[number];
export type CodigoServidor = (typeof CODIGOS_SERVIDOR)[number];

export const esquemaCodigoError = z.enum([...CODIGOS_MOTOR, ...CODIGOS_SERVIDOR]);
export type CodigoError = z.infer<typeof esquemaCodigoError>;

/** También lo dice la web por su cuenta cuando el servidor ya no puede ni contestar. */
export const MENSAJE_SIN_PLAZAS_HOY = 'Hoy ya no caben más partidas. Vuelve mañana.';

/** `mensaje` está en español y se puede enseñar tal cual. */
export interface ErrorMotor {
  codigo: CodigoMotor;
  mensaje: string;
}

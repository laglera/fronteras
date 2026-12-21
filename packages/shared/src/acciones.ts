import { z } from 'zod';
import { esquemaJugadorId, esquemaTerritorioId, esquemaTipoPacto } from './estado';

const cantidad = z.number().int().min(1).max(999);

/** Acciones que solo puede hacer quien tiene el turno. */
export const esquemaAccion = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('reclutar'),
    territorio: esquemaTerritorioId,
    tropas: cantidad,
  }),
  /** Sube un nivel. */
  z.strictObject({ tipo: z.literal('fortificar'), territorio: esquemaTerritorioId }),
  z.strictObject({
    tipo: z.literal('mover'),
    origen: esquemaTerritorioId,
    destino: esquemaTerritorioId,
    tropas: cantidad,
  }),
  z.strictObject({
    tipo: z.literal('atacar'),
    origen: esquemaTerritorioId,
    destino: esquemaTerritorioId,
    tropas: cantidad,
  }),
  z.strictObject({ tipo: z.literal('terminarTurno') }),
]);
export type Accion = z.infer<typeof esquemaAccion>;

/** Operaciones permitidas en cualquier momento, también fuera del turno propio. */
export const esquemaOperacion = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('proponer'),
    para: esquemaJugadorId,
    pacto: esquemaTipoPacto,
  }),
  z.strictObject({
    tipo: z.literal('responder'),
    propuestaId: z.string().min(1).max(32),
    aceptar: z.boolean(),
  }),
  z.strictObject({ tipo: z.literal('cancelar'), pactoId: z.string().min(1).max(32) }),
  z.strictObject({ tipo: z.literal('traicionar'), pactoId: z.string().min(1).max(32) }),
]);
export type OperacionDiplomatica = z.infer<typeof esquemaOperacion>;

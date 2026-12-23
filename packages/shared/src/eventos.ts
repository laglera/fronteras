import { z } from 'zod';
import {
  esquemaJugadorId,
  esquemaPacto,
  esquemaPropuesta,
  esquemaResultado,
  esquemaTerritorioId,
} from './estado';

const natural = z.number().int().nonnegative();
const jugadorId = esquemaJugadorId;
const territorio = esquemaTerritorioId;

export const esquemaTipoMensajeRapido = z.enum([
  'alianza', // «¿Alianza?»
  'cuidado', // «Cuidado con…»: `destino` es de quién se avisa
  'gracias', // «Gracias»
  'arrepentiras', // «Te arrepentirás»
]);
export type TipoMensajeRapido = z.infer<typeof esquemaTipoMensajeRapido>;

/** Lo que ha pasado, en orden. Sirve para el historial y las animaciones, no para el estado. */
export const esquemaEvento = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('partidaIniciada'), orden: z.array(jugadorId) }),
  z.strictObject({
    tipo: z.literal('turnoIniciado'),
    jugadorId,
    ronda: z.number().int().min(1),
    /** Tropas que recibe para colocar. */
    tropas: natural,
  }),
  z.strictObject({ tipo: z.literal('turnoTerminado'), jugadorId }),
  z.strictObject({
    tipo: z.literal('colocacion'),
    jugadorId,
    territorio,
    tropas: natural,
    /** Terminó el turno sin colocarlas y se han colocado solas. */
    automatica: z.boolean(),
  }),
  z.strictObject({
    tipo: z.literal('movimiento'),
    jugadorId,
    origen: territorio,
    destino: territorio,
    tropas: natural,
  }),
  z.strictObject({
    tipo: z.literal('conquista'),
    jugadorId,
    /** null = territorio neutral */
    defensor: jugadorId.nullable(),
    origen: territorio,
    destino: territorio,
    enviadas: natural,
    /** Las que pierde cada bando: todas las que defendían. */
    bajas: natural,
  }),
  z.strictObject({ tipo: z.literal('jugadorEliminado'), jugadorId }),

  // Privados: solo para `propuesta.de` y `propuesta.para`.
  z.strictObject({ tipo: z.literal('pactoPropuesto'), propuesta: esquemaPropuesta }),
  z.strictObject({ tipo: z.literal('pactoRechazado'), propuesta: esquemaPropuesta }),
  z.strictObject({ tipo: z.literal('propuestaCaducada'), propuesta: esquemaPropuesta }),

  // Públicos.
  z.strictObject({ tipo: z.literal('pactoFirmado'), pacto: esquemaPacto }),
  z.strictObject({ tipo: z.literal('pactoCancelado'), pacto: esquemaPacto, por: jugadorId }),
  z.strictObject({ tipo: z.literal('pactoTraicionado'), pacto: esquemaPacto, por: jugadorId }),
  /** Ha vencido, o ya no quedan jugadores suficientes para tener pactos. */
  z.strictObject({
    tipo: z.literal('pactoTerminado'),
    pacto: esquemaPacto,
    motivo: z.enum(['vencido', 'disuelto']),
  }),

  z.strictObject({ tipo: z.literal('partidaTerminada'), resultado: esquemaResultado }),

  /** Lo crea el servidor, no el motor. Es público. */
  z.strictObject({
    tipo: z.literal('mensajeRapido'),
    de: jugadorId,
    mensaje: esquemaTipoMensajeRapido,
    destino: jugadorId.nullable(),
  }),
]);
export type Evento = z.infer<typeof esquemaEvento>;

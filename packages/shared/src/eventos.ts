import { z } from 'zod';
import {
  esquemaContinenteId,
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
    /** Todas las que recibe. Lo que no dan el terreno ni los continentes es la ventaja de salida. */
    tropas: natural,
    porTerreno: natural,
    /** Los que tiene enteros, cada uno con sus tropas de más. */
    continentes: z.array(esquemaContinenteId),
  }),
  z.strictObject({ tipo: z.literal('turnoTerminado'), jugadorId }),
  z.strictObject({
    tipo: z.literal('refuerzo'),
    jugadorId,
    territorio,
    tropas: natural,
    /** Terminó el turno sin usarlas y se han repartido solas. */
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
  /** Una conquista le da el último territorio que le faltaba. */
  z.strictObject({
    tipo: z.literal('continenteCompleto'),
    jugadorId,
    continente: esquemaContinenteId,
  }),
  /** Una conquista lo deja a falta de un solo territorio. */
  z.strictObject({
    tipo: z.literal('continenteCasi'),
    jugadorId,
    continente: esquemaContinenteId,
    falta: territorio,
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

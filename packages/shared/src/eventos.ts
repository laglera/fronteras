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

export const esquemaInformeCombate = z.strictObject({
  atacante: jugadorId,
  /** null = territorio neutral */
  defensor: jugadorId.nullable(),
  origen: territorio,
  destino: territorio,
  enviadas: natural,
  /** Valores finales de A y D, redondeados a un decimal para mostrarlos. */
  ataque: z.number().nonnegative(),
  defensa: z.number().nonnegative(),
  tropasDefensoras: natural,
  milicia: natural,
  apoyoAliado: natural,
  guarnicionNecesaria: z.number().int().min(1),
  resultado: z.enum(['conquista', 'victoriaSinOcupacion', 'derrota']),
  bajasAtacante: natural,
  bajasDefensor: natural,
  supervivientes: natural,
});
export type InformeCombate = z.infer<typeof esquemaInformeCombate>;

/** Lo que ha pasado, en orden. Sirve para el historial y las animaciones, no para el estado. */
export const esquemaEvento = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('partidaIniciada'), orden: z.array(jugadorId) }),
  z.strictObject({
    tipo: z.literal('turnoIniciado'),
    jugadorId,
    ronda: z.number().int().min(1),
    oro: natural,
    /** Lo que ha cambiado su comida, contando la que gasta la población al crecer. */
    comida: z.number().int(),
  }),
  z.strictObject({ tipo: z.literal('turnoTerminado'), jugadorId }),
  z.strictObject({ tipo: z.literal('capitalPerdida'), jugadorId, territorio }),
  z.strictObject({ tipo: z.literal('capitalTrasladada'), jugadorId, territorio }),
  z.strictObject({ tipo: z.literal('revuelta'), jugadorId, territorio }),
  z.strictObject({ tipo: z.literal('hambre'), jugadorId, tropasPerdidas: natural }),
  z.strictObject({
    tipo: z.literal('reclutamiento'),
    jugadorId,
    territorio,
    tropas: natural,
  }),
  z.strictObject({ tipo: z.literal('fortificacion'), jugadorId, territorio, nivel: natural }),
  z.strictObject({
    tipo: z.literal('movimiento'),
    jugadorId,
    origen: territorio,
    destino: territorio,
    tropas: natural,
  }),
  z.strictObject({ tipo: z.literal('combate'), informe: esquemaInformeCombate }),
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

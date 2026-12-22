import { z } from 'zod';
import { TERRITORIO_IDS, type TerritorioId } from './mapa';

/*
 * Estado de la partida y vista de cada jugador.
 *
 * Todos los objetos son estrictos: una clave de más hace fallar la validación. Así, validar una
 * vista con `esquemaVista` demuestra que no lleva semilla, tokens ni otros datos internos.
 */

const entero = z.number().int();
const natural = entero.nonnegative();

export const esquemaTerritorioId = z.enum(
  TERRITORIO_IDS as unknown as readonly [TerritorioId, ...TerritorioId[]],
);

/** Identificador público dentro de una partida. No es secreto y no sirve para entrar. */
export const esquemaJugadorId = z.string().regex(/^j[1-4]$/);
export type JugadorId = z.infer<typeof esquemaJugadorId>;

const esquemaIdCorto = z.string().min(1).max(32);

export const esquemaTerritorio = z.strictObject({
  id: esquemaTerritorioId,
  /** null = neutral */
  dueno: esquemaJugadorId.nullable(),
  /** Total de tropas, agotadas incluidas. */
  tropas: natural,
  /** Cuántas de `tropas` no pueden mover ni atacar en este turno. */
  agotadas: natural,
  poblacion: entero.min(1),
  lealtad: natural.max(100),
  fortificacion: natural,
  /** Tropas compradas aquí en el turno en curso; se pone a 0 al empezar cada turno. */
  reclutadasEsteTurno: natural,
});
export type Territorio = z.infer<typeof esquemaTerritorio>;

export const esquemaJugador = z.strictObject({
  id: esquemaJugadorId,
  apodo: z.string(),
  /** Bot desde el principio. Las sustituciones por ausencia van en el mensaje `sala`. */
  esBot: z.boolean(),
  /** Orden de turno, desde 0. También decide cuadrante, color y símbolo. */
  asiento: natural.max(3),
  /** null si la ha perdido y aún no ha empezado su siguiente turno, o si está eliminado. */
  capital: esquemaTerritorioId.nullable(),
  oro: natural,
  comida: natural,
  eliminado: z.boolean(),
  turnosTerminados: natural,
  /** Última ronda, incluida, en la que no puede firmar pactos por haber traicionado. */
  sinPactosHastaRonda: natural.nullable(),
});
export type Jugador = z.infer<typeof esquemaJugador>;

export const esquemaTipoPacto = z.enum(['noAgresion', 'alianza']);
export type TipoPacto = z.infer<typeof esquemaTipoPacto>;

export const esquemaPacto = z.strictObject({
  id: esquemaIdCorto,
  tipo: esquemaTipoPacto,
  jugadores: z.tuple([esquemaJugadorId, esquemaJugadorId]),
  /** Última ronda, incluida, en la que está vigente. */
  hastaRonda: natural,
  /** Quién lo canceló con aviso, si alguien lo hizo. */
  canceladoPor: esquemaJugadorId.nullable(),
});
export type Pacto = z.infer<typeof esquemaPacto>;

export const esquemaPropuesta = z.strictObject({
  id: esquemaIdCorto,
  tipo: esquemaTipoPacto,
  de: esquemaJugadorId,
  para: esquemaJugadorId,
  /** Caduca cuando el destinatario alcanza este número de `turnosTerminados`. */
  caducaConTurnos: natural,
});
export type Propuesta = z.infer<typeof esquemaPropuesta>;

export const esquemaResultado = z.strictObject({
  /** null = empate */
  ganador: esquemaJugadorId.nullable(),
  motivo: z.enum(['dominio', 'ultimoEnPie', 'puntos', 'empate']),
  /** De mejor a peor. */
  clasificacion: z.array(
    z.strictObject({
      jugadorId: esquemaJugadorId,
      puntos: natural,
      territorios: natural,
      tropas: natural,
    }),
  ),
});
export type Resultado = z.infer<typeof esquemaResultado>;

const camposTablero = {
  fase: z.enum(['enCurso', 'terminada']),
  /** Empieza en 1. */
  ronda: entero.min(1),
  /** `numero` empieza en 1 y crece en cada turno de la partida. */
  turno: z.strictObject({ jugadorId: esquemaJugadorId, numero: entero.min(1) }),
  /** Por orden de asiento; incluye a los eliminados. */
  jugadores: z.array(esquemaJugador).min(2).max(4),
  territorios: z.record(esquemaTerritorioId, esquemaTerritorio),
  pactos: z.array(esquemaPacto),
  resultado: esquemaResultado.nullable(),
};

export const esquemaTablero = z.strictObject(camposTablero);
/**
 * Parte pública común a `EstadoPartida` y `VistaPartida`. Las consultas del motor reciben un
 * `Tablero` para poder ejecutarse igual en el servidor y en el navegador.
 */
export type Tablero = z.infer<typeof esquemaTablero>;

export const esquemaEstado = z.strictObject({
  ...camposTablero,
  semilla: natural,
  /** Estado interno del generador de azar. */
  azar: natural,
  propuestas: z.array(esquemaPropuesta),
  /** Contador para crear identificadores de pactos y propuestas. */
  siguienteId: natural,
});
/** Estado completo. Solo existe en el servidor: nunca se envía. */
export type EstadoPartida = z.infer<typeof esquemaEstado>;

export const esquemaTerritorioVista = esquemaTerritorio.extend({
  /** Tropas mínimas para controlar a su población. */
  guarnicion: entero.min(1),
  milicia: natural,
  /** false también para los neutrales. */
  conSuministro: z.boolean(),
});
export type TerritorioVista = z.infer<typeof esquemaTerritorioVista>;

const esquemaPrevision = z.strictObject({
  oro: natural,
  /** Lo que cambiará su comida, contando la que gasta la población al crecer. */
  comida: entero,
  /** No habrá comida para todas sus tropas. */
  hambre: z.boolean(),
});
export type Prevision = z.infer<typeof esquemaPrevision>;

export const esquemaJugadorVista = esquemaJugador.extend({
  puntos: natural,
  numTerritorios: natural,
  numTropas: natural,
  poblacionTotal: natural,
  /** Lo que pasará al empezar su próximo turno si nada cambia. */
  prevision: esquemaPrevision,
});
export type JugadorVista = z.infer<typeof esquemaJugadorVista>;

export const esquemaVista = z.strictObject({
  ...camposTablero,
  yo: esquemaJugadorId,
  jugadores: z.array(esquemaJugadorVista).min(2).max(4),
  territorios: z.record(esquemaTerritorioId, esquemaTerritorioVista),
  /** Solo las que `yo` ha enviado o recibido. */
  propuestas: z.array(esquemaPropuesta),
});
/** Lo que ve un jugador. Es asignable a `Tablero`. */
export type VistaPartida = z.infer<typeof esquemaVista>;

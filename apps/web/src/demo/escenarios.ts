import { motor } from '@fronteras/engine';
import {
  BALANCE,
  type ContinenteId,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Territorio,
  type TerritorioId,
} from '@fronteras/shared';
import type { Sala } from '../red/tipos';

/** Partidas preparadas para ver la interfaz sin servidor. Las reglas son las del juego. */

export interface Escenario {
  nombre: string;
  sala: Sala;
  /** Estado completo, como el que guarda el servidor. */
  partida: EstadoPartida | null;
  eventos: Evento[];
  segundos: number;
}

const APODOS = ['Ana', 'Leo', 'Marta', 'Bruno'];
const IDS: readonly JugadorId[] = ['j1', 'j2', 'j3', 'j4'];

type Cambios = Partial<Record<TerritorioId, Partial<Territorio>>>;

/** `j1` es siempre quien mira y quien juega primero. */
function crearPartida(n: 2 | 4, cambios: Cambios = {}, apodos = APODOS): EstadoPartida {
  const participantes = IDS.slice(0, n).map((id, i) => ({
    id,
    apodo: apodos[i]!,
    esBot: i === 3,
  }));
  // Los asientos se sortean con la semilla: se busca una que los deje en orden.
  let semilla = 1;
  let { estado } = motor.crearPartida({ semilla, participantes });
  while (!estado.jugadores.every((j, i) => j.id === IDS[i]))
    ({ estado } = motor.crearPartida({ semilla: ++semilla, participantes }));
  for (const id of Object.keys(cambios) as TerritorioId[])
    Object.assign(estado.territorios[id], cambios[id]);
  return estado;
}

const RONDA = 4;

/** Una partida ya empezada, con el turno en manos de `turno`. */
function avanzada(
  cambios: Cambios,
  extra: Partial<EstadoPartida> = {},
  turno = 0,
  apodos = APODOS,
): EstadoPartida {
  const estado = crearPartida(4, cambios, apodos);
  estado.jugadores.forEach((j, i) => {
    j.tropasNuevas = i === turno ? [4, 5, 4, 5][i]! : 0;
    j.turnosTerminados = RONDA - 1 + (i < turno ? 1 : 0);
  });
  return {
    ...estado,
    ronda: RONDA,
    turno: { jugadorId: IDS[turno]!, numero: (RONDA - 1) * 4 + turno + 1 },
    ...extra,
  };
}

function crearSala(n: number, fase: Sala['fase'] = 'enCurso', apodos = APODOS): Sala {
  return {
    codigo: 'MAPA42',
    tipo: 'privada',
    fase,
    anfitrion: 'j1',
    participantes: IDS.slice(0, n).map((id, i) => ({
      id,
      apodo: apodos[i]!,
      esBot: i === 3,
      conectado: true,
      sustituidoPorBot: false,
    })),
  };
}

const AVANCE: Cambios = {
  'no-a': { tropas: 6 },
  'no-b': { tropas: 5 },
  'no-c': { dueno: 'j1', tropas: 4 },
  'no-d': { tropas: 4 },
  'no-e': { tropas: 4 },
  'ne-c': { dueno: 'j2', tropas: 2 },
  'ne-b': { tropas: 5 },
};

const conquista = (
  jugadorId: JugadorId,
  origen: TerritorioId,
  destino: TerritorioId,
  defensor: JugadorId | null = null,
): Evento => ({ tipo: 'conquista', jugadorId, defensor, origen, destino, enviadas: 6, bajas: 4 });
const empieza = (
  jugadorId: JugadorId,
  ronda: number,
  tropas: number,
  continentes: ContinenteId[] = [],
): Evento => ({
  tipo: 'turnoIniciado',
  jugadorId,
  ronda,
  tropas,
  porTerreno: continentes.reduce((n, c) => n - BALANCE.continentes[c], tropas),
  continentes,
});
const refuerza = (jugadorId: JugadorId, territorio: TerritorioId, tropas: number): Evento => ({
  tipo: 'refuerzo',
  jugadorId,
  territorio,
  tropas,
  automatica: false,
});

/** Al empezar se reciben unas cuantas más, para igualar la salida. */
const PRIMERO: Evento = {
  tipo: 'turnoIniciado',
  jugadorId: 'j1',
  ronda: 1,
  tropas: 5,
  porTerreno: 2,
  continentes: [],
};
const TURNO_DE_LEO: Evento[] = [
  empieza('j2', 3, 5),
  refuerza('j2', 'ne-b', 2),
  conquista('j2', 'ne-b', 'ne-c'),
  { tipo: 'turnoTerminado', jugadorId: 'j2' },
];
const MI_TURNO: Evento[] = [...TURNO_DE_LEO, empieza('j1', RONDA, 4)];
const TURNO_DE_BOT: Evento[] = [
  ...MI_TURNO,
  { tipo: 'turnoTerminado', jugadorId: 'j1' },
  empieza('j4', RONDA, 5),
  refuerza('j4', 'se-e', 3),
  conquista('j4', 'se-e', 'se-f'),
];

const ALIANZAS: EstadoPartida['pactos'] = [
  { id: 'p1', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
  { id: 'p2', jugadores: ['j3', 'j4'], hastaRonda: 5, canceladoPor: 'j4' },
];
const PROPUESTAS: EstadoPartida['propuestas'] = [
  { id: 'q1', de: 'j3', para: 'j1', caducaConTurnos: 5 },
  { id: 'q2', de: 'j4', para: 'j1', caducaConTurnos: 5 },
];

const CERCO: Cambios = {
  'no-a': { tropas: 6 },
  'no-b': { tropas: 5 },
  'no-c': { dueno: 'j2', tropas: 6 },
  'no-d': { tropas: 5 },
  'no-e': { dueno: 'j3', tropas: 2 },
  'no-f': { dueno: 'j1', tropas: 9 },
  'ne-f': { tropas: 2 },
  'so-f': { tropas: 8 },
};

const APODOS_LARGOS = ['Capitana Lúa', 'Guillermo García', 'WWWWWWWWWWWWWWWW', 'Bartolomé Díaz'];
const cargada = avanzada(
  {
    ...AVANCE,
    'no-a': { tropas: 124, agotadas: 20 },
    'no-b': { tropas: 2 },
    'no-d': { tropas: 38 },
    'no-f': { dueno: 'j1', tropas: 3 },
    'so-f': { dueno: 'j3', tropas: 11 },
    'se-f': { dueno: 'j4', tropas: 27, agotadas: 27 },
    'ne-f': { dueno: 'j2', tropas: 19 },
    'se-c': { dueno: 'j4', tropas: 13 },
    'so-c': { dueno: 'j3', tropas: 5 },
  },
  { pactos: ALIANZAS },
  0,
  APODOS_LARGOS,
);

const terminada = avanzada(
  {
    ...AVANCE,
    'no-f': { dueno: 'j1', tropas: 6 },
    'so-a': { dueno: 'j1', tropas: 5 },
    'so-b': { dueno: 'j1', tropas: 3 },
    'so-d': { dueno: 'j1', tropas: 4 },
    'so-e': { dueno: null },
  },
  {
    fase: 'terminada',
    ronda: 10,
    resultado: {
      ganador: 'j1',
      motivo: 'rondas',
      clasificacion: [
        { jugadorId: 'j1', territorios: 9, tropas: 46 },
        { jugadorId: 'j2', territorios: 5, tropas: 21 },
        { jugadorId: 'j4', territorios: 4, tropas: 17 },
        { jugadorId: 'j3', territorios: 0, tropas: 0 },
      ],
    },
  },
);
terminada.jugadores[2]!.eliminado = true;

const enPartida = (
  nombre: string,
  partida: EstadoPartida,
  extra: Partial<Omit<Escenario, 'partida'>> = {},
): Escenario & { partida: EstadoPartida } => ({
  nombre,
  partida,
  sala: crearSala(partida.jugadores.length),
  eventos: MI_TURNO,
  segundos: 52,
  ...extra,
});

export const ESCENARIOS = {
  miTurno: enPartida('Mi turno', avanzada(AVANCE)),
  cerco: enPartida('Mi turno, con cinco objetivos', avanzada(CERCO)),
  apuros: enPartida('Mi turno, tras perder territorios', avanzada({ ...CERCO, 'no-a': { tropas: 20 } }), {
    eventos: [
      { tipo: 'turnoTerminado', jugadorId: 'j1' },
      empieza('j2', 3, 5),
      conquista('j2', 'ne-c', 'no-c', 'j1'),
      { tipo: 'turnoTerminado', jugadorId: 'j2' },
      empieza('j3', 3, 4),
      conquista('j3', 'so-e', 'no-e', 'j1'),
      { tipo: 'turnoTerminado', jugadorId: 'j3' },
      empieza('j1', RONDA, 4),
    ],
  }),
  acabado: enPartida(
    'Mi turno, sin nada más que conquistar',
    avanzada({ ...AVANCE, 'no-c': { dueno: 'j1', tropas: 4, agotadas: 4 }, 'no-e': { tropas: 2 } }),
  ),
  socio: enPartida('Mi turno, con una alianza', avanzada(AVANCE, { pactos: ALIANZAS })),
  propuestas: enPartida(
    'Mi turno, con dos propuestas',
    avanzada(AVANCE, { propuestas: PROPUESTAS }),
  ),
  turnoAjeno: enPartida('Turno de otra persona', avanzada(AVANCE, {}, 1), {
    eventos: TURNO_DE_LEO.slice(0, 3),
  }),
  bot: enPartida(
    'Turno de un bot',
    avanzada({ ...AVANCE, 'se-f': { dueno: 'j4', tropas: 3, agotadas: 3 } }, {}, 3),
    { eventos: TURNO_DE_BOT },
  ),
  pactos: enPartida(
    'Alianzas y propuestas',
    avanzada(
      AVANCE,
      {
        pactos: [{ id: 'p3', jugadores: ['j2', 'j4'], hastaRonda: 6, canceladoPor: null }],
        propuestas: PROPUESTAS.slice(0, 1),
      },
      2,
    ),
    {
      eventos: [
        ...MI_TURNO,
        { tipo: 'turnoTerminado', jugadorId: 'j1' },
        empieza('j3', RONDA, 4),
        { tipo: 'mensajeRapido', de: 'j3', mensaje: 'cuidado', destino: 'j2' },
      ],
    },
  ),
  ausente: enPartida('Un bot juega por mí', avanzada(AVANCE), {
    sala: {
      ...crearSala(4),
      participantes: crearSala(4).participantes.map((p) => ({
        ...p,
        sustituidoPorBot: p.id === 'j1',
      })),
    },
  }),
  dos: enPartida('2 jugadores', crearPartida(2), { eventos: [empieza('j1', 1, 4)] }),
  cuatro: enPartida('4 jugadores, primera ronda', crearPartida(4), { eventos: [PRIMERO] }),
  cargado: enPartida('Cargado de datos', cargada, {
    segundos: 9,
    sala: crearSala(4, 'enCurso', APODOS_LARGOS),
  }),
  final: enPartida('Final', terminada, { sala: crearSala(4, 'terminada') }),
  sala: {
    nombre: 'Sala de espera',
    sala: crearSala(1, 'esperando'),
    partida: null,
    eventos: [],
    segundos: 0,
  },
  invitado: {
    nombre: 'Sala, como invitado',
    sala: { ...crearSala(3, 'esperando'), anfitrion: 'j2' },
    partida: null,
    eventos: [],
    segundos: 0,
  },
} satisfies Record<string, Escenario>;

export type NombreEscenario = keyof typeof ESCENARIOS;

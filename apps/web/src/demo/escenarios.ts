import { motor } from '@fronteras/engine';
import type { EstadoPartida, Evento, InformeCombate, JugadorId, Territorio, TerritorioId } from '@fronteras/shared';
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
    j.oro = [14, 9, 11, 6][i]!;
    j.comida = [8, 12, 5, 3][i]!;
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
  'no-a': { tropas: 6, fortificacion: 1, poblacion: 14 },
  'no-b': { tropas: 5 },
  'no-c': { dueno: 'j1', tropas: 11, lealtad: 45 },
  'no-d': { tropas: 4 },
  'no-e': { tropas: 6 },
  'ne-c': { dueno: 'j2', tropas: 2, lealtad: 45 },
  'ne-b': { tropas: 5 },
};

const conquista = (
  atacante: JugadorId,
  origen: TerritorioId,
  destino: TerritorioId,
  defensor: JugadorId | null = null,
  cambios: Partial<InformeCombate> = {},
): Evento => ({
  tipo: 'combate',
  informe: {
    atacante,
    defensor,
    origen,
    destino,
    enviadas: 6,
    ataque: 6.3,
    defensa: 3.7,
    tropasDefensoras: 3,
    milicia: 0,
    apoyoAliado: 0,
    guarnicionNecesaria: 2,
    resultado: 'conquista',
    bajasAtacante: 3,
    bajasDefensor: 3,
    supervivientes: 3,
    ...cambios,
  },
});

const TURNO_DE_LEO: Evento[] = [
  { tipo: 'turnoIniciado', jugadorId: 'j2', ronda: 3, oro: 9, comida: 4 },
  { tipo: 'reclutamiento', jugadorId: 'j2', territorio: 'ne-b', tropas: 2 },
  conquista('j2', 'ne-b', 'ne-c'),
  { tipo: 'turnoTerminado', jugadorId: 'j2' },
];
const MI_TURNO: Evento[] = [
  ...TURNO_DE_LEO,
  { tipo: 'turnoIniciado', jugadorId: 'j1', ronda: RONDA, oro: 11, comida: 3 },
];
const TURNO_DE_BOT: Evento[] = [
  ...MI_TURNO,
  { tipo: 'turnoTerminado', jugadorId: 'j1' },
  { tipo: 'turnoIniciado', jugadorId: 'j4', ronda: RONDA, oro: 7, comida: 1 },
  { tipo: 'reclutamiento', jugadorId: 'j4', territorio: 'se-e', tropas: 3 },
  conquista('j4', 'se-e', 'se-f'),
];

const negociando = (turno: number) =>
  avanzada(
    AVANCE,
    {
      pactos: [
        { id: 'p1', tipo: 'alianza', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
        { id: 'p2', tipo: 'alianza', jugadores: ['j3', 'j4'], hastaRonda: 5, canceladoPor: 'j4' },
      ],
      propuestas: [
        { id: 'q1', tipo: 'noAgresion', de: 'j3', para: 'j1', caducaConTurnos: 5 },
        { id: 'q2', tipo: 'noAgresion', de: 'j4', para: 'j2', caducaConTurnos: 5 },
      ],
    },
    turno,
  );

const CERCO: Cambios = {
  'no-a': { tropas: 6 },
  'no-b': { tropas: 1 },
  'no-c': { dueno: 'j2', tropas: 6, lealtad: 45 },
  'no-d': { tropas: 5, lealtad: 12, poblacion: 24 },
  'no-e': { dueno: 'j3', tropas: 2, lealtad: 45 },
  'no-f': { dueno: 'j1', tropas: 9, lealtad: 45 },
  'ne-f': { tropas: 2 },
  'so-f': { tropas: 6, fortificacion: 1 },
};

/** He perdido terreno desde mi turno anterior y me queda la comida justa. */
const apuros = avanzada({ ...CERCO, 'no-a': { tropas: 20 } });
apuros.jugadores[0]!.comida = 3;

const APODOS_LARGOS = ['Capitana Lúa', 'Guillermo García', 'WWWWWWWWWWWWWWWW', 'Bartolomé Díaz'];
const cargada = avanzada(
  {
    ...AVANCE,
    'no-a': { tropas: 124, agotadas: 20, fortificacion: 2, poblacion: 16 },
    'no-b': { tropas: 1, lealtad: 15 },
    'no-d': { tropas: 38, fortificacion: 2 },
    'no-f': { dueno: 'j1', tropas: 2, lealtad: 40 },
    'so-f': { dueno: 'j3', tropas: 11 },
    'se-f': { dueno: 'j4', tropas: 27, agotadas: 27, fortificacion: 1 },
    'ne-f': { dueno: 'j2', tropas: 19 },
    'se-c': { dueno: 'j4', tropas: 13 },
    'so-c': { dueno: 'j3', tropas: 5 },
  },
  {
    pactos: [
      ...negociando(0).pactos,
      { id: 'p3', tipo: 'noAgresion', jugadores: ['j1', 'j2'], hastaRonda: 5, canceladoPor: 'j2' },
    ],
    propuestas: [
      { id: 'q3', tipo: 'noAgresion', de: 'j3', para: 'j1', caducaConTurnos: 5 },
      { id: 'q4', tipo: 'noAgresion', de: 'j4', para: 'j1', caducaConTurnos: 5 },
    ],
  },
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
      motivo: 'puntos',
      clasificacion: [
        { jugadorId: 'j1', puntos: 57, territorios: 9, tropas: 46 },
        { jugadorId: 'j2', puntos: 31, territorios: 5, tropas: 21 },
        { jugadorId: 'j4', puntos: 24, territorios: 4, tropas: 17 },
        { jugadorId: 'j3', puntos: 0, territorios: 0, tropas: 0 },
      ],
    },
  },
);
Object.assign(terminada.jugadores[2]!, { eliminado: true, capital: null });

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
  apuros: enPartida('Mi turno, tras varios ataques y con poca comida', apuros, {
    eventos: [
      { tipo: 'turnoTerminado', jugadorId: 'j1' },
      { tipo: 'turnoIniciado', jugadorId: 'j2', ronda: 3, oro: 9, comida: 4 },
      conquista('j2', 'ne-c', 'no-c', 'j1'),
      conquista('j2', 'no-c', 'no-b', 'j1', {
        resultado: 'victoriaSinOcupacion',
        supervivientes: 1,
      }),
      { tipo: 'turnoTerminado', jugadorId: 'j2' },
      { tipo: 'turnoIniciado', jugadorId: 'j3', ronda: 3, oro: 9, comida: 4 },
      conquista('j3', 'so-a', 'no-e', 'j1'),
      { tipo: 'turnoTerminado', jugadorId: 'j3' },
      { tipo: 'turnoIniciado', jugadorId: 'j1', ronda: RONDA, oro: 11, comida: -3 },
    ],
  }),
  socio: enPartida('Mi turno, con una alianza', negociando(0)),
  turnoAjeno: enPartida('Turno de otra persona', avanzada(AVANCE, {}, 1), {
    eventos: TURNO_DE_LEO.slice(0, 3),
  }),
  bot: enPartida(
    'Turno de un bot',
    avanzada({ ...AVANCE, 'se-f': { dueno: 'j4', tropas: 3, agotadas: 3, lealtad: 40 } }, {}, 3),
    { eventos: TURNO_DE_BOT },
  ),
  pactos: enPartida('Pactos y propuestas', negociando(2), {
    eventos: [
      ...MI_TURNO,
      { tipo: 'turnoTerminado', jugadorId: 'j1' },
      { tipo: 'turnoIniciado', jugadorId: 'j3', ronda: RONDA, oro: 9, comida: -2 },
      { tipo: 'mensajeRapido', de: 'j3', mensaje: 'cuidado', destino: 'j2' },
    ],
  }),
  ausente: enPartida('Un bot juega por mí', avanzada(AVANCE), {
    sala: {
      ...crearSala(4),
      participantes: crearSala(4).participantes.map((p) => ({
        ...p,
        sustituidoPorBot: p.id === 'j1',
      })),
    },
  }),
  dos: enPartida('2 jugadores', crearPartida(2)),
  cuatro: enPartida('4 jugadores, primera ronda', crearPartida(4)),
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

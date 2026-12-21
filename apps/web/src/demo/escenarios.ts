import {
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  type Evento,
  type JugadorId,
  type JugadorVista,
  type Posicion,
  type TerritorioId,
  type TerritorioVista,
  type VistaPartida,
} from '@fronteras/shared';
import type { Sala } from '../red/tipos';

/** Partidas inventadas para ver la interfaz sin servidor. Los números son de muestra. */

export interface Escenario {
  nombre: string;
  sala: Sala;
  vista: VistaPartida | null;
  eventos: Evento[];
  segundos: number;
}

const APODOS = ['Ana', 'Leo', 'Marta', 'Bruno'];
const IDS: readonly JugadorId[] = ['j1', 'j2', 'j3', 'j4'];
const GUARNICION: Record<Posicion, number> = { a: 3, b: 2, c: 2, d: 2, e: 1, f: 3 };
const MILICIA: Record<Posicion, number> = { a: 2, b: 1, c: 0, d: 1, e: 0, f: 1 };

type Cambios = Partial<Record<TerritorioId, Partial<TerritorioVista>>>;

function crearVista(n: 2 | 3 | 4, cambios: Cambios = {}): VistaPartida {
  const cuadrantes: readonly string[] = CUADRANTES_POR_JUGADORES[n];
  const territorios = Object.fromEntries(
    TERRITORIO_IDS.map((id): [TerritorioId, TerritorioVista] => {
      const { cuadrante, posicion, poblacionInicial } = MAPA[id];
      const asiento = cuadrantes.indexOf(cuadrante);
      const inicial = posicion !== 'c' && posicion !== 'f';
      const dueno = asiento >= 0 && inicial ? IDS[asiento]! : null;
      return [
        id,
        {
          id,
          dueno,
          tropas: dueno ? (posicion === 'a' ? 8 : 3) : GUARNICION[posicion] + 1,
          agotadas: 0,
          poblacion: poblacionInicial,
          lealtad: dueno ? 80 : 60,
          fortificacion: 0,
          reclutadasEsteTurno: 0,
          guarnicion: GUARNICION[posicion],
          milicia: MILICIA[posicion],
          conSuministro: dueno !== null,
          ...cambios[id],
        },
      ];
    }),
  ) as Record<TerritorioId, TerritorioVista>;

  const jugadores = IDS.slice(0, n).map((id, asiento): JugadorVista => {
    const suyos = Object.values(territorios).filter((t) => t.dueno === id);
    const suma = (f: (t: TerritorioVista) => number) => suyos.reduce((s, t) => s + f(t), 0);
    return {
      id,
      apodo: APODOS[asiento]!,
      esBot: asiento === 3,
      asiento,
      capital: `${CUADRANTES_POR_JUGADORES[n][asiento] ?? 'no'}-a`,
      oro: [14, 9, 11, 6][asiento]!,
      comida: [8, 12, 5, 3][asiento]!,
      eliminado: false,
      turnosTerminados: 3,
      sinPactosHastaRonda: null,
      puntos: [28, 25, 22, 19][asiento]!,
      numTerritorios: suyos.length,
      numTropas: suma((t) => t.tropas),
      poblacionTotal: suma((t) => t.poblacion),
      prevision: { oro: [11, 9, 9, 7][asiento]!, comida: [3, 4, -2, 1][asiento]! },
    };
  });

  return {
    fase: 'enCurso',
    ronda: 4,
    turno: { jugadorId: 'j1', numero: 3 * n + 1 },
    jugadores,
    territorios,
    pactos: [],
    resultado: null,
    yo: 'j1',
    propuestas: [],
  };
}

function crearSala(n: number, fase: Sala['fase'] = 'enCurso'): Sala {
  return {
    codigo: 'MAPA42',
    tipo: 'privada',
    fase,
    anfitrion: 'j1',
    participantes: IDS.slice(0, n).map((id, i) => ({
      id,
      apodo: APODOS[i]!,
      esBot: i === 3,
      conectado: true,
      sustituidoPorBot: false,
    })),
  };
}

const AVANCE: Cambios = {
  'no-a': { tropas: 6, fortificacion: 1, poblacion: 14, guarnicion: 4 },
  'no-b': { tropas: 5 },
  'no-c': { dueno: 'j1', tropas: 7, lealtad: 45, conSuministro: true },
  'no-d': { tropas: 4, agotadas: 2 },
  'no-e': { tropas: 6 },
  'ne-c': { dueno: 'j2', tropas: 2, conSuministro: true },
  'ne-b': { tropas: 5 },
};

const eventosMuestra: Evento[] = [
  { tipo: 'turnoIniciado', jugadorId: 'j2', ronda: 3, oro: 9, comida: 4 },
  { tipo: 'reclutamiento', jugadorId: 'j2', territorio: 'ne-b', tropas: 2 },
  {
    tipo: 'combate',
    informe: {
      atacante: 'j2',
      defensor: null,
      origen: 'ne-b',
      destino: 'ne-c',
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
    },
  },
  { tipo: 'turnoTerminado', jugadorId: 'j2' },
  { tipo: 'turnoIniciado', jugadorId: 'j1', ronda: 4, oro: 11, comida: 3 },
];

const cuatro = crearVista(4, AVANCE);

const sinOcupar = crearVista(4, {
  ...AVANCE,
  'no-e': { tropas: 8 },
  'no-f': { tropas: 4, poblacion: 14, guarnicion: 4, milicia: 2 },
});

const pactos: VistaPartida = {
  ...crearVista(4, AVANCE),
  turno: { jugadorId: 'j3', numero: 15 },
  pactos: [
    { id: 'p1', tipo: 'alianza', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
    { id: 'p2', tipo: 'noAgresion', jugadores: ['j2', 'j4'], hastaRonda: 5, canceladoPor: 'j4' },
  ],
  propuestas: [
    { id: 'q1', tipo: 'noAgresion', de: 'j3', para: 'j1', caducaConTurnos: 4 },
    { id: 'q2', tipo: 'noAgresion', de: 'j1', para: 'j4', caducaConTurnos: 4 },
  ],
};

const cargada = crearVista(4, {
  ...AVANCE,
  'no-a': { tropas: 124, agotadas: 20, fortificacion: 2, poblacion: 16, guarnicion: 4 },
  'no-b': { tropas: 1, lealtad: 15 },
  'no-d': { tropas: 38, fortificacion: 2 },
  'no-f': { dueno: 'j1', tropas: 2, lealtad: 40, conSuministro: false },
  'so-f': { dueno: 'j3', tropas: 11, conSuministro: true },
  'se-f': { dueno: 'j4', tropas: 27, agotadas: 27, fortificacion: 1, conSuministro: true },
  'ne-f': { dueno: 'j2', tropas: 19, conSuministro: false },
  'se-c': { dueno: 'j4', tropas: 13, conSuministro: true },
  'so-c': { dueno: 'j3', tropas: 5, conSuministro: true },
});
const APODOS_LARGOS = ['Capitana Lúa', 'Guillermo García', 'WWWWWWWWWWWWWWWW', 'Bartolomé Díaz'];
cargada.jugadores = cargada.jugadores.map((j, i) => ({ ...j, apodo: APODOS_LARGOS[i]! }));
cargada.pactos = [
  ...pactos.pactos,
  { id: 'p3', tipo: 'noAgresion', jugadores: ['j1', 'j2'], hastaRonda: 6, canceladoPor: 'j2' },
];
cargada.propuestas = pactos.propuestas;

const terminada: VistaPartida = {
  ...crearVista(4, {
    ...AVANCE,
    'no-f': { dueno: 'j1', tropas: 6 },
    'so-a': { dueno: 'j1', tropas: 5 },
    'so-b': { dueno: 'j1', tropas: 3 },
    'so-d': { dueno: 'j1', tropas: 4 },
    'so-e': { dueno: null },
  }),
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
};
terminada.jugadores = terminada.jugadores.map((j) =>
  j.id === 'j3' ? { ...j, eliminado: true, capital: null } : j,
);

const partida = (
  nombre: string,
  vista: VistaPartida,
  extra: Partial<Omit<Escenario, 'vista'>> = {},
): Escenario & { vista: VistaPartida } => ({
  nombre,
  vista,
  sala: crearSala(vista.jugadores.length),
  eventos: eventosMuestra,
  segundos: 52,
  ...extra,
});

export const ESCENARIOS = {
  miTurno: partida('Mi turno', cuatro),
  turnoAjeno: partida('Turno ajeno', { ...cuatro, turno: { jugadorId: 'j2', numero: 14 } }),
  sinOcupacion: partida('Victoria sin ocupación', sinOcupar),
  pactos: partida('Pactos y propuestas', pactos, {
    eventos: [
      ...eventosMuestra,
      { tipo: 'mensajeRapido', de: 'j3', mensaje: 'cuidado', destino: 'j2' },
    ],
  }),
  dos: partida('2 jugadores', crearVista(2)),
  tres: partida('3 jugadores', crearVista(3)),
  cuatro: partida('4 jugadores', crearVista(4)),
  cargado: partida('Móvil cargado de datos', cargada, { segundos: 9 }),
  final: partida('Final', terminada, { sala: crearSala(4, 'terminada') }),
  sala: {
    nombre: 'Sala de espera',
    sala: crearSala(1, 'esperando'),
    vista: null,
    eventos: [],
    segundos: 0,
  },
} satisfies Record<string, Escenario>;

export type NombreEscenario = keyof typeof ESCENARIOS;

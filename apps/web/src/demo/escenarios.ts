import { motor } from '@fronteras/engine';
import {
  BALANCE,
  LIMITES,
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

/** De quién es cada territorio en las partidas avanzadas: Ana, en el centro del mapa. */
const ZONAS: readonly (readonly TerritorioId[])[] = [
  [
    'espana-y-francia',
    'europa-central',
    'paises-nordicos',
    'rusia',
    'ucrania-y-balcanes',
    'groenlandia',
    'siberia',
    'egipto-y-libia',
    'oriente-medio',
  ],
  [
    'alaska-y-canada-oeste',
    'canada-este',
    'ee-uu-oeste',
    'ee-uu-este',
    'mexico-y-centroamerica',
    'colombia-y-venezuela',
    'islas-britanicas',
  ],
  [
    'lejano-oriente',
    'china',
    'japon-y-corea',
    'indochina',
    'asia-central',
    'india',
    'indonesia-y-filipinas',
    'australia',
  ],
  [
    'africa-occidental',
    'africa-central',
    'africa-oriental',
    'africa-austral',
    'magreb',
    'brasil',
    'argentina-y-chile',
    'peru-y-bolivia',
  ],
];
const EN_CASA: Cambios = Object.fromEntries(
  ZONAS.flatMap((zona, i) => zona.map((id) => [id, { dueno: IDS[i]!, tropas: 5 }])),
);

/** Una partida ya empezada, con el turno en manos de `turno` y las tropas nuevas que le tocan. */
function avanzada(
  cambios: Cambios,
  extra: Partial<EstadoPartida> = {},
  turno = 0,
  apodos = APODOS,
): EstadoPartida {
  const estado = crearPartida(4, EN_CASA, apodos);
  for (const id of Object.keys(cambios) as TerritorioId[])
    Object.assign(estado.territorios[id], cambios[id]);
  const { jugadores } = motor.vistaPara(estado, 'j1');
  estado.jugadores.forEach((j, i) => {
    j.tropasNuevas = i === turno ? jugadores[i]!.tropasPorTurno : 0;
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
    revancha: null,
  };
}

/** A Ana le falta un territorio para tener Europa entera. */
const AVANCE: Cambios = {
  'espana-y-francia': { tropas: 8 },
  'europa-central': { tropas: 10 },
  'paises-nordicos': { tropas: 6 },
  rusia: { tropas: 9 },
  'ucrania-y-balcanes': { tropas: 8 },
  groenlandia: { tropas: 9 },
  siberia: { tropas: 8 },
  'egipto-y-libia': { tropas: 9 },
  'oriente-medio': { tropas: 7 },
  'canada-este': { tropas: 3 },
  'islas-britanicas': { tropas: 4 },
  china: { tropas: 4 },
  'lejano-oriente': { tropas: 14 },
  'asia-central': { tropas: 18 },
  india: { tropas: 15 },
  magreb: { tropas: 6 },
  'africa-occidental': { tropas: 16 },
  'africa-central': { tropas: 19 },
  'africa-oriental': { tropas: 16 },
};

const conquista = (
  jugadorId: JugadorId,
  origen: TerritorioId,
  destino: TerritorioId,
  defensor: JugadorId,
): Evento => ({ tipo: 'conquista', jugadorId, defensor, origen, destino, enviadas: 6, bajas: 4 });
const empieza = (
  jugadorId: JugadorId,
  ronda: number,
  tropas: number,
  porTerritorios = tropas,
  continentes: ContinenteId[] = [],
): Evento => ({ tipo: 'turnoIniciado', jugadorId, ronda, tropas, porTerritorios, continentes });
/** El aviso con el que empezó el turno en curso, con sus números de verdad. */
function turnoDe(partida: EstadoPartida): Evento {
  const { jugadorId } = partida.turno;
  const deEste = <T extends { id: JugadorId }>(lista: readonly T[]) =>
    lista.find((j) => j.id === jugadorId)!;
  const { tropasPorTurno, continentes } = deEste(motor.vistaPara(partida, 'j1').jugadores);
  const porTerritorios = continentes.reduce((n, c) => n - BALANCE.continentes[c], tropasPorTurno);
  const { tropasNuevas } = deEste(partida.jugadores);
  return empieza(jugadorId, partida.ronda, tropasNuevas, porTerritorios, continentes);
}
const refuerza = (jugadorId: JugadorId, territorio: TerritorioId, tropas: number): Evento => ({
  tipo: 'refuerzo',
  jugadorId,
  territorio,
  tropas,
  automatica: false,
});

const TURNO_DE_LEO: Evento[] = [
  empieza('j2', 3, 9),
  refuerza('j2', 'alaska-y-canada-oeste', 2),
  conquista('j2', 'alaska-y-canada-oeste', 'canada-este', 'j1'),
];
const FIN_DE_LEO: Evento[] = [...TURNO_DE_LEO, { tipo: 'turnoTerminado', jugadorId: 'j2' }];

const ALIANZAS: EstadoPartida['pactos'] = [
  { id: 'p1', jugadores: ['j1', 'j2'], hastaRonda: 7, canceladoPor: null },
  { id: 'p2', jugadores: ['j3', 'j4'], hastaRonda: 5, canceladoPor: 'j4' },
];
const PROPUESTAS: EstadoPartida['propuestas'] = [
  { id: 'q1', de: 'j3', para: 'j1', caducaConTurnos: 5 },
  { id: 'q2', de: 'j4', para: 'j1', caducaConTurnos: 5 },
];

const CERCO: Cambios = {
  'espana-y-francia': { tropas: 9 },
  'europa-central': { tropas: 8 },
  'paises-nordicos': { tropas: 10 },
  rusia: { tropas: 9 },
  magreb: { dueno: 'j1', tropas: 13 },
  groenlandia: { tropas: 7 },
  siberia: { tropas: 8 },
  'canada-este': { tropas: 4 },
  'islas-britanicas': { tropas: 6 },
  'oriente-medio': { dueno: 'j3', tropas: 7 },
  'ucrania-y-balcanes': { dueno: 'j3', tropas: 3 },
  'egipto-y-libia': { dueno: 'j4', tropas: 4 },
  'africa-occidental': { tropas: 18 },
  'lejano-oriente': { tropas: 14 },
  china: { tropas: 14 },
  'asia-central': { tropas: 14 },
};

const APODOS_LARGOS = ['Capitana Lúa', 'Guillermo García', 'WWWWWWWWWWWWWWWW', 'Bartolomé Díaz'];
const cargada = avanzada(
  {
    ...AVANCE,
    'paises-nordicos': { tropas: 124, agotadas: 20 },
    rusia: { tropas: 5 },
    'espana-y-francia': { tropas: 38 },
    'islas-britanicas': { dueno: 'j1', tropas: 3 },
    siberia: { dueno: 'j3', tropas: 11 },
    magreb: { tropas: 27 },
    groenlandia: { dueno: 'j2', tropas: 19 },
    'egipto-y-libia': { dueno: 'j4', tropas: 13 },
  },
  { pactos: ALIANZAS },
  0,
  APODOS_LARGOS,
);

/** Se acaban las rondas y gana quien más territorios tiene. */
function terminar(partida: EstadoPartida): EstadoPartida {
  const clasificacion = motor
    .vistaPara(partida, 'j1')
    .jugadores.map((j) => ({
      jugadorId: j.id,
      territorios: j.numTerritorios,
      tropas: j.numTropas,
    }))
    .sort((a, b) => b.territorios - a.territorios || b.tropas - a.tropas);
  return {
    ...partida,
    jugadores: partida.jugadores.map((j) => ({
      ...j,
      tropasNuevas: 0,
      eliminado: clasificacion.some((c) => c.jugadorId === j.id && c.territorios === 0),
    })),
    fase: 'terminada',
    ronda: BALANCE.partida.rondas,
    resultado: { ganador: clasificacion[0]!.jugadorId, motivo: 'rondas', clasificacion },
  };
}
const terminada = terminar(
  avanzada({
    ...AVANCE,
    'islas-britanicas': { dueno: 'j1', tropas: 6 },
    magreb: { dueno: 'j1', tropas: 4 },
    'canada-este': { dueno: 'j1', tropas: 5 },
    'asia-central': { dueno: 'j1', tropas: 5 },
    'lejano-oriente': { dueno: 'j1', tropas: 5 },
    china: { dueno: 'j1', tropas: 3 },
    'japon-y-corea': { dueno: 'j1', tropas: 4 },
    indochina: { dueno: 'j4', tropas: 3 },
  }),
);

const enPartida = (
  nombre: string,
  partida: EstadoPartida,
  extra: Partial<Omit<Escenario, 'partida'>> = {},
): Escenario & { partida: EstadoPartida } => ({
  nombre,
  partida,
  sala: crearSala(partida.jugadores.length),
  eventos: [...FIN_DE_LEO, turnoDe(partida)],
  segundos: 52,
  ...extra,
});

const dos = crearPartida(2);
const cuatro = crearPartida(4);
const cerco = avanzada(CERCO);
const apuros = avanzada({ ...CERCO, 'paises-nordicos': { tropas: 24 } });
const deBot = avanzada({ ...AVANCE, 'egipto-y-libia': { dueno: 'j4', tropas: 3, agotadas: 3 } }, {}, 3);
const conPactos = avanzada(
  AVANCE,
  {
    pactos: [{ id: 'p3', jugadores: ['j2', 'j4'], hastaRonda: 6, canceladoPor: null }],
    propuestas: PROPUESTAS.slice(0, 1),
  },
  2,
);

export const ESCENARIOS = {
  miTurno: enPartida('Mi turno', avanzada(AVANCE)),
  cerco: enPartida('Mi turno, con cinco objetivos', cerco),
  apuros: enPartida('Mi turno, tras perder territorios', apuros, {
    eventos: [
      { tipo: 'turnoTerminado', jugadorId: 'j1' },
      empieza('j2', 3, 9),
      conquista('j2', 'canada-este', 'islas-britanicas', 'j1'),
      { tipo: 'turnoTerminado', jugadorId: 'j2' },
      empieza('j3', 3, 11),
      conquista('j3', 'oriente-medio', 'ucrania-y-balcanes', 'j1'),
      { tipo: 'turnoTerminado', jugadorId: 'j3' },
      turnoDe(apuros),
    ],
  }),
  acabado: enPartida(
    'Mi turno, sin nada más que conquistar',
    avanzada({ ...AVANCE, groenlandia: { tropas: 9, agotadas: 9 } }),
  ),
  socio: enPartida('Mi turno, con una alianza', avanzada(AVANCE, { pactos: ALIANZAS })),
  propuestas: enPartida(
    'Mi turno, con dos propuestas',
    avanzada(AVANCE, { propuestas: PROPUESTAS }),
  ),
  turnoAjeno: enPartida('Turno de otra persona', avanzada(AVANCE, {}, 1), {
    eventos: TURNO_DE_LEO,
  }),
  bot: enPartida('Turno de un bot', deBot, {
    eventos: [
      ...FIN_DE_LEO,
      turnoDe(deBot),
      refuerza('j4', 'africa-central', 3),
      conquista('j4', 'africa-central', 'egipto-y-libia', 'j1'),
    ],
  }),
  pactos: enPartida('Alianzas y propuestas', conPactos, {
    eventos: [
      ...FIN_DE_LEO,
      turnoDe(conPactos),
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
  dos: enPartida('2 jugadores', dos, { eventos: [turnoDe(dos)] }),
  cuatro: enPartida('4 jugadores, primera ronda', cuatro, { eventos: [turnoDe(cuatro)] }),
  comienzo: enPartida('El comienzo de una partida', cuatro, {
    eventos: [{ tipo: 'partidaIniciada', orden: [...IDS] }, turnoDe(cuatro)],
  }),
  cargado: enPartida('Cargado de datos', cargada, {
    segundos: 9,
    sala: crearSala(4, 'enCurso', APODOS_LARGOS),
  }),
  final: enPartida('Final', terminada, { sala: crearSala(4, 'terminada') }),
  revancha: enPartida('Final, con la revancha pedida', terminada, {
    sala: {
      ...crearSala(4, 'terminada'),
      revancha: { aceptan: ['j2'], limiteMs: Date.now() + LIMITES.esperaRevanchaMs },
    },
  }),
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

/** El mismo escenario, con quien mira jugando con otro color. */
export function conColor(escenario: Escenario, color: number): Escenario {
  if (!escenario.partida) return escenario;
  const jugadores = escenario.partida.jugadores.map((j) =>
    j.id === 'j1' ? { ...j, color } : j.color === color ? { ...j, color: 0 } : j,
  );
  return { ...escenario, partida: { ...escenario.partida, jugadores } };
}

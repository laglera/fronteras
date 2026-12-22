import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  type EstadoPartida,
  type Evento,
  type Jugador,
  type JugadorId,
  type Prevision,
  type Tablero,
  type Territorio,
} from '@fronteras/shared';
import { comprobarFinal, perderCapital, terminarPorPuntos } from './final';
import { vencerPactos } from './pactos';
import {
  clonarTablero,
  comidaPorTurno,
  guarnicion,
  jugadorDe,
  limitarLealtad,
  oroPorTurno,
  territoriosDe,
} from './tablero';

/** De más a menos población. Los empates conservan el orden del mapa. */
function porPoblacion(territorios: readonly Territorio[]): Territorio[] {
  return [...territorios].sort((a, b) => b.poblacion - a.poblacion);
}

function trasladarCapital(tablero: Tablero, jugador: Jugador, eventos: Evento[]): void {
  if (jugador.capital !== null) return;
  const [nueva] = porPoblacion(territoriosDe(tablero, jugador.id));
  if (!nueva) return;
  jugador.capital = nueva.id;
  eventos.push({ tipo: 'capitalTrasladada', jugadorId: jugador.id, territorio: nueva.id });
}

function actualizarLealtad(territorio: Territorio): void {
  const { subidaConGuarnicion, bajadaSinGuarnicion } = BALANCE.lealtad;
  const cubierta = territorio.tropas >= guarnicion(territorio);
  territorio.lealtad = limitarLealtad(
    territorio.lealtad + (cubierta ? subidaConGuarnicion : -bajadaSinGuarnicion),
  );
}

function comprobarRevueltas(tablero: Tablero, jugador: Jugador, eventos: Evento[]): void {
  for (const territorio of territoriosDe(tablero, jugador.id)) {
    if (territorio.lealtad >= BALANCE.lealtad.umbralRevuelta) continue;
    territorio.dueno = null;
    territorio.tropas = guarnicion(territorio);
    territorio.lealtad = BALANCE.lealtad.trasRevuelta;
    eventos.push({ tipo: 'revuelta', jugadorId: jugador.id, territorio: territorio.id });
    if (jugador.capital === territorio.id) perderCapital(tablero, jugador.id, eventos);
  }
}

function pasarHambre(propios: readonly Territorio[], jugadorId: JugadorId, eventos: Evento[]) {
  const { lealtadPerdidaPorHambre, divisorTropasHambre } = BALANCE.comida;
  let tropasPerdidas = 0;
  for (const territorio of propios) {
    territorio.lealtad = limitarLealtad(territorio.lealtad - lealtadPerdidaPorHambre);
    if (territorio.tropas <= 1) continue;
    const bajas = Math.max(1, Math.floor(territorio.tropas / divisorTropasHambre));
    territorio.tropas -= bajas;
    tropasPerdidas += bajas;
  }
  eventos.push({ tipo: 'hambre', jugadorId, tropasPerdidas });
}

function crecer(propios: readonly Territorio[], jugador: Jugador): void {
  const { lealtadMinimaCrecer, comidaPorCrecer, crecimiento } = BALANCE.poblacion;
  for (const territorio of porPoblacion(propios)) {
    if (jugador.comida < comidaPorCrecer) return;
    const { poblacionMaxima } = MAPA[territorio.id];
    if (territorio.lealtad < lealtadMinimaCrecer || territorio.poblacion >= poblacionMaxima) {
      continue;
    }
    jugador.comida -= comidaPorCrecer;
    territorio.poblacion = Math.min(poblacionMaxima, territorio.poblacion + crecimiento);
  }
}

/** Los 7 pasos automáticos del inicio de turno, sobre la copia de trabajo. */
function aplicarInicioDeTurno(
  tablero: Tablero,
  jugadorId: JugadorId,
  eventos: Evento[],
): Prevision {
  const jugador = jugadorDe(tablero, jugadorId);
  const comidaInicial = jugador.comida;
  for (const id of TERRITORIO_IDS) tablero.territorios[id].reclutadasEsteTurno = 0;

  trasladarCapital(tablero, jugador, eventos);
  for (const territorio of territoriosDe(tablero, jugadorId)) {
    territorio.agotadas = 0;
    actualizarLealtad(territorio);
  }
  comprobarRevueltas(tablero, jugador, eventos);

  const propios = territoriosDe(tablero, jugadorId);
  const oro = propios.reduce((suma, t) => suma + oroPorTurno(t), 0);
  jugador.oro += oro;

  const tropas = propios.reduce((suma, t) => suma + t.tropas, 0);
  const reservas =
    jugador.comida +
    propios.reduce((suma, t) => suma + comidaPorTurno(t.id), 0) -
    Math.ceil(tropas / BALANCE.comida.divisorMantenimiento);
  jugador.comida = Math.max(0, reservas);
  const hambre = reservas < 0;
  if (hambre) pasarHambre(propios, jugadorId, eventos);

  crecer(propios, jugador);
  return { oro, comida: jugador.comida - comidaInicial, hambre };
}

export function prever(tablero: Tablero, jugadorId: JugadorId): Prevision {
  return aplicarInicioDeTurno(clonarTablero(tablero), jugadorId, []);
}

/** Empieza el turno de `tablero.turno.jugadorId` y anuncia todo lo que ha pasado. */
export function iniciarTurno(tablero: EstadoPartida, eventos: Evento[]): void {
  const { jugadorId } = tablero.turno;
  const consecuencias: Evento[] = [];
  const { oro, comida } = aplicarInicioDeTurno(tablero, jugadorId, consecuencias);
  eventos.push(
    { tipo: 'turnoIniciado', jugadorId, ronda: tablero.ronda, oro, comida },
    ...consecuencias,
  );
  comprobarFinal(tablero, eventos);
}

/** Pasa al siguiente jugador que siga en la partida, o la cierra tras la última ronda. */
export function avanzarTurno(tablero: EstadoPartida, eventos: Evento[]): void {
  while (tablero.fase === 'enCurso') {
    const { asiento } = jugadorDe(tablero, tablero.turno.jugadorId);
    const activos = tablero.jugadores.filter((j) => !j.eliminado);
    let siguiente = activos.find((j) => j.asiento > asiento);
    if (!siguiente) {
      if (tablero.ronda >= BALANCE.partida.rondas) {
        terminarPorPuntos(tablero, eventos);
        return;
      }
      vencerPactos(tablero, eventos);
      tablero.ronda++;
      siguiente = activos[0];
    }
    if (!siguiente) throw new Error('No queda ningún jugador en la partida.');

    tablero.turno = { jugadorId: siguiente.id, numero: tablero.turno.numero + 1 };
    iniciarTurno(tablero, eventos);
    // Una revuelta puede eliminar a quien empieza: entonces juega el siguiente.
    if (!siguiente.eliminado) return;
  }
}

import {
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Resultado,
  type Tablero,
  territoriosParaGanar,
} from '@fronteras/shared';
import { disolverPactos } from './pactos';
import { recuento, territoriosDe } from './tablero';

type Puesto = Resultado['clasificacion'][number];

function comparar(a: Puesto, b: Puesto): number {
  return b.territorios - a.territorios || b.tropas - a.tropas;
}

/** De mejor a peor. Los empates completos conservan el orden de asiento. */
function clasificar(tablero: Tablero): Puesto[] {
  return tablero.jugadores
    .map(({ id }): Puesto => {
      const { territorios, tropas } = recuento(tablero, id);
      return { jugadorId: id, territorios, tropas };
    })
    .sort(comparar);
}

function cerrar(tablero: Tablero, resultado: Resultado, eventos: Evento[]): void {
  tablero.fase = 'terminada';
  tablero.resultado = resultado;
  eventos.push({ tipo: 'partidaTerminada', resultado });
}

function ganaAlInstante(
  tablero: Tablero,
  ganador: JugadorId,
  motivo: 'dominio' | 'ultimoEnPie',
  eventos: Evento[],
): void {
  cerrar(tablero, { ganador, motivo, clasificacion: clasificar(tablero) }, eventos);
}

/**
 * Elimina a quien se haya quedado sin territorios, deshace sus pactos y cierra la partida si ya hay
 * ganador.
 */
export function comprobarFinal(tablero: EstadoPartida, eventos: Evento[]): void {
  let hayEliminados = false;
  for (const jugador of tablero.jugadores) {
    if (jugador.eliminado || territoriosDe(tablero, jugador.id).length > 0) continue;
    hayEliminados = true;
    jugador.eliminado = true;
    eventos.push({ tipo: 'jugadorEliminado', jugadorId: jugador.id });
  }
  if (hayEliminados) disolverPactos(tablero, eventos);

  const activos = tablero.jugadores.filter((j) => !j.eliminado);
  const meta = territoriosParaGanar(tablero.jugadores.length);
  const dominante = activos.find((j) => territoriosDe(tablero, j.id).length >= meta);
  const [primero] = activos;
  if (dominante) ganaAlInstante(tablero, dominante.id, 'dominio', eventos);
  else if (activos.length === 1 && primero) {
    ganaAlInstante(tablero, primero.id, 'ultimoEnPie', eventos);
  }
}

/** Cierre al acabar la última ronda: gana quien tenga más territorios. */
export function terminarPorRondas(tablero: Tablero, eventos: Evento[]): void {
  const clasificacion = clasificar(tablero);
  const [primero, segundo] = clasificacion;
  if (!primero) throw new Error('Una partida no puede terminar sin jugadores.');
  const empate = segundo !== undefined && comparar(primero, segundo) === 0;
  cerrar(
    tablero,
    empate
      ? { ganador: null, motivo: 'empate', clasificacion }
      : { ganador: primero.jugadorId, motivo: 'rondas', clasificacion },
    eventos,
  );
}

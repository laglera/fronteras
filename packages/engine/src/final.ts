import {
  BALANCE,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type Resultado,
  type Tablero,
} from '@fronteras/shared';
import { disolverPactos } from './pactos';
import { jugadorDe, recuento, territoriosDe } from './tablero';

type Puesto = Resultado['clasificacion'][number];

function comparar(a: Puesto, b: Puesto): number {
  return b.puntos - a.puntos || b.territorios - a.territorios || b.tropas - a.tropas;
}

/** De mejor a peor. Los empates completos conservan el orden de asiento. */
function clasificar(tablero: Tablero): Puesto[] {
  return tablero.jugadores
    .map(({ id }): Puesto => {
      const { puntos, territorios, tropas } = recuento(tablero, id);
      return { jugadorId: id, puntos, territorios, tropas };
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
  // Quien gana va primero aunque otro sume más puntos.
  const clasificacion = clasificar(tablero).sort(
    (a, b) => Number(b.jugadorId === ganador) - Number(a.jugadorId === ganador),
  );
  cerrar(tablero, { ganador, motivo, clasificacion }, eventos);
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
    jugador.capital = null;
    eventos.push({ tipo: 'jugadorEliminado', jugadorId: jugador.id });
  }
  if (hayEliminados) disolverPactos(tablero, eventos);

  const activos = tablero.jugadores.filter((j) => !j.eliminado);
  const dominante = activos.find(
    (j) => territoriosDe(tablero, j.id).length >= BALANCE.partida.territoriosParaGanar,
  );
  const [primero] = activos;
  if (dominante) ganaAlInstante(tablero, dominante.id, 'dominio', eventos);
  else if (activos.length === 1 && primero) {
    ganaAlInstante(tablero, primero.id, 'ultimoEnPie', eventos);
  }
}

/** Cierre al acabar la última ronda. */
export function terminarPorPuntos(tablero: Tablero, eventos: Evento[]): void {
  const clasificacion = clasificar(tablero);
  const [primero, segundo] = clasificacion;
  if (!primero) throw new Error('Una partida no puede terminar sin jugadores.');
  const empate = segundo !== undefined && comparar(primero, segundo) === 0;
  cerrar(
    tablero,
    empate
      ? { ganador: null, motivo: 'empate', clasificacion }
      : { ganador: primero.jugadorId, motivo: 'puntos', clasificacion },
    eventos,
  );
}

/** El jugador se queda sin capital, y por tanto sin suministro, hasta su siguiente turno. */
export function perderCapital(tablero: Tablero, jugadorId: JugadorId, eventos: Evento[]): void {
  const jugador = jugadorDe(tablero, jugadorId);
  if (jugador.capital === null) return;
  eventos.push({ tipo: 'capitalPerdida', jugadorId, territorio: jugador.capital });
  jugador.capital = null;
}

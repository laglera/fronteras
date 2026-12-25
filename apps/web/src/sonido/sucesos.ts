import {
  BALANCE,
  territoriosParaGanar,
  type Evento,
  type JugadorId,
  type VistaPartida,
} from '@fronteras/shared';
import { importancia, type Efecto } from './catalogo';

/*
 * Qué suena con cada cosa que pasa. Solo lo que afecta a quien escucha: lo que hacen los demás
 * entre ellos no suena.
 */

export function efectoDe(evento: Evento, yo: JugadorId): Efecto | null {
  switch (evento.tipo) {
    case 'turnoIniciado':
      return evento.jugadorId === yo ? 'tu-turno' : null;
    case 'refuerzo':
      // Las que se reparten solas al terminar no las ha puesto nadie.
      return evento.jugadorId === yo && !evento.automatica ? 'reforzar' : null;
    case 'movimiento':
      return evento.jugadorId === yo ? 'mover' : null;
    case 'conquista':
      return evento.jugadorId === yo ? 'conquistar' : evento.defensor === yo ? 'perder' : null;
    case 'continenteCompleto':
      return evento.jugadorId === yo ? 'continente' : null;
    case 'pactoPropuesto':
      return evento.propuesta.para === yo ? 'propuesta' : null;
    case 'pactoFirmado':
      return evento.pacto.jugadores.includes(yo) ? 'alianza' : null;
    case 'pactoTraicionado':
      return evento.pacto.jugadores.includes(yo) ? 'traicion' : null;
    case 'partidaTerminada':
      return evento.resultado.ganador === yo ? 'victoria' : 'derrota';
    default:
      return null;
  }
}

/** Lo que se oye de varias cosas que han pasado juntas: una sola, la que más importa. */
export function queSuena(
  eventos: readonly Evento[],
  yo: JugadorId,
  /** Con la pestaña oculta solo se avisa de que toca jugar. */
  oculta: boolean,
): Efecto | null {
  const efectos = eventos
    .map((evento) => efectoDe(evento, yo))
    .filter((efecto) => efecto !== null)
    .filter((efecto) => !oculta || efecto === 'tu-turno');
  return efectos.reduce<Efecto | null>(
    (mejor, efecto) => (mejor && importancia(mejor) >= importancia(efecto) ? mejor : efecto),
    null,
  );
}

const RONDAS_FINALES = 2;
const CERCA_DE_GANAR = 2;

/** Queda poco: se acaban las rondas o a alguien le falta muy poco para ganar. */
export function hayTension({ ronda, jugadores }: VistaPartida): boolean {
  const meta = territoriosParaGanar(jugadores.length);
  return (
    BALANCE.partida.rondas - ronda <= RONDAS_FINALES ||
    jugadores.some((j) => meta - j.numTerritorios <= CERCA_DE_GANAR)
  );
}

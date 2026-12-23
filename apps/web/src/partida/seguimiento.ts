import {
  MAPA,
  type Evento,
  type JugadorId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import type { Jugada, ResultadoMapa } from '../mapa/Mapamundi';
import type { EntradaCronica } from '../red/tipos';
import { enumerar, tropas } from '../textos';

/** Órdenes del turno en curso, si no lo juega quien mira la pantalla. La última, al final. */
export function ordenesAjenas(
  cronica: readonly EntradaCronica[],
  vista: VistaPartida,
  mio: boolean,
): readonly EntradaCronica[] {
  const { jugadorId } = vista.turno;
  if (mio || vista.fase !== 'enCurso') return [];
  const inicio = cronica.findLastIndex(
    ({ evento }) => evento.tipo === 'turnoIniciado' && evento.jugadorId === jugadorId,
  );
  return cronica.slice(inicio + 1).filter(({ evento }) => jugadaDe(evento)?.jugadorId === jugadorId);
}

/** Dónde ocurre una orden, para señalarla en el mapa. */
export function jugadaDe(evento: Evento): Jugada | null {
  switch (evento.tipo) {
    case 'conquista':
    case 'movimiento':
      return { jugadorId: evento.jugadorId, origen: evento.origen, destino: evento.destino };
    case 'colocacion':
      return { jugadorId: evento.jugadorId, origen: null, destino: evento.territorio };
    default:
      return null;
  }
}

/** Resultado de una conquista propia, para enseñarlo junto al territorio. */
export function resultadoDe({
  destino,
  enviadas,
  bajas,
}: Extract<Evento, { tipo: 'conquista' }>): ResultadoMapa {
  const quedan = enviadas - bajas;
  return {
    territorio: destino,
    titulo: `Has conquistado ${MAPA[destino].nombre}`,
    texto: `Pierdes ${tropas(bajas)}. ${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} allí.`,
  };
}

/** Territorios que se nombran, como mucho, para que quepa en una línea. */
const NOMBRADOS = 3;
const listar = (partes: readonly string[]) =>
  enumerar(
    partes.length > NOMBRADOS
      ? [...partes.slice(0, NOMBRADOS), `${partes.length - NOMBRADOS} más`]
      : partes,
  );

/**
 * Lo que he perdido desde que terminé mi turno anterior, o null si no ha sido nada o ya he dado
 * alguna orden en este.
 */
export function resumenDe(cronica: readonly EntradaCronica[], vista: VistaPartida): string | null {
  const { yo } = vista;
  const eventos = cronica.map(({ evento }) => evento);
  const inicio = eventos.findLastIndex((e) => e.tipo === 'turnoIniciado' && e.jugadorId === yo);
  if (inicio < 0 || eventos.slice(inicio).some((e) => jugadaDe(e)?.jugadorId === yo)) return null;
  const anterior = eventos
    .slice(0, inicio)
    .findLastIndex(
      (e) => (e.tipo === 'turnoTerminado' || e.tipo === 'turnoIniciado') && e.jugadorId === yo,
    );
  const conquistas = eventos.slice(anterior + 1).filter((e) => e.tipo === 'conquista');
  const apodo = (id: JugadorId) => jugadorDe(vista, id)?.apodo ?? '';
  const perdidos = conquistas
    .filter((e) => e.defensor === yo)
    .map(({ destino, jugadorId }) => {
      // Si después se lo ha quitado otra persona, en el mapa ya se ve de otro color.
      const ultima = conquistas.findLast((e) => e.destino === destino)!;
      const ahora = ultima.jugadorId === jugadorId ? '' : `, ahora de ${apodo(ultima.jugadorId)}`;
      return `${MAPA[destino].nombre} (${apodo(jugadorId)}${ahora})`;
    });
  return perdidos.length ? `Has perdido ${listar(perdidos)}.` : null;
}

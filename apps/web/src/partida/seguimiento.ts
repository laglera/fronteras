import {
  BALANCE,
  CONTINENTES,
  MAPA,
  type Evento,
  type JugadorId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import type { Jugada, ResultadoMapa } from '../mapa/Mapamundi';
import type { EntradaCronica } from '../red/tipos';
import { enumerar, tropas } from '../textos';
import { casiCompletos, procedencia } from './continentes';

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
    case 'refuerzo':
      return { jugadorId: evento.jugadorId, origen: null, destino: evento.territorio };
    default:
      return null;
  }
}

/** Resultado de mi última conquista, para enseñarlo junto al territorio. */
export function resultadoDe(
  cronica: readonly EntradaCronica[],
  { destino, enviadas, bajas, jugadorId }: Extract<Evento, { tipo: 'conquista' }>,
): ResultadoMapa {
  const quedan = enviadas - bajas;
  // Lo que haya supuesto para un continente viene justo detrás.
  const eventos = cronica.map(({ evento }) => evento);
  const despues = eventos.slice(
    eventos.findLastIndex((e) => e.tipo === 'conquista' && e.destino === destino) + 1,
  );
  const completo = despues.find(
    (e) => e.tipo === 'continenteCompleto' && e.jugadorId === jugadorId,
  );
  const casi = despues.find((e) => e.tipo === 'continenteCasi' && e.jugadorId === jugadorId);
  const extra =
    completo?.tipo === 'continenteCompleto'
      ? ` ¡${CONTINENTES[completo.continente].nombre} es tuya! +${BALANCE.continentes[completo.continente]} en cada turno.`
      : casi?.tipo === 'continenteCasi'
        ? ` Te falta ${MAPA[casi.falta].nombre} para tener ${CONTINENTES[casi.continente].nombre} entera.`
        : '';
  return {
    territorio: destino,
    titulo: `Has conquistado ${MAPA[destino].nombre}`,
    texto: `Pierdes ${tropas(bajas)}. ${quedan === 1 ? 'Queda' : 'Quedan'} ${quedan} allí.${extra}`,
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

/** De dónde salen las tropas de mi turno, hasta que doy la primera orden. */
export function procedenciaDe(
  cronica: readonly EntradaCronica[],
  vista: VistaPartida,
): string | null {
  const eventos = cronica.map(({ evento }) => evento);
  const inicio = eventos.findLastIndex((e) => e.tipo === 'turnoIniciado');
  const evento = eventos[inicio];
  if (evento?.tipo !== 'turnoIniciado' || evento.jugadorId !== vista.yo) return null;
  return eventos.slice(inicio).some((e) => jugadaDe(e)) ? null : procedencia(vista, evento);
}

/** Si un rival acaba de rechazar mi propuesta y no le he hecho otra. */
export function haRechazado(
  cronica: readonly EntradaCronica[],
  yo: JugadorId,
  rival: JugadorId,
): boolean {
  const eventos = cronica.map(({ evento }) => evento);
  const ultimo = eventos
    .slice(eventos.findLastIndex((e) => e.tipo === 'turnoIniciado') + 1)
    .findLast(
      (e) =>
        (e.tipo === 'pactoPropuesto' || e.tipo === 'pactoRechazado') &&
        e.propuesta.de === yo &&
        e.propuesta.para === rival,
    );
  return ultimo?.tipo === 'pactoRechazado';
}

/** Qué rival acaba de completar un continente o de quedarse a un territorio: el que más daría. */
function avisoContinentes(eventos: readonly Evento[], vista: VistaPartida): string | null {
  const casi = casiCompletos(vista);
  const avisos = eventos.flatMap((e) => {
    if (e.tipo !== 'continenteCompleto' && e.tipo !== 'continenteCasi') return [];
    const rival = jugadorDe(vista, e.jugadorId);
    if (!rival || rival.id === vista.yo) return [];
    const premio = BALANCE.continentes[e.continente];
    const { nombre } = CONTINENTES[e.continente];
    // Solo si sigue siendo así.
    if (rival.continentes.includes(e.continente))
      return [
        {
          peso: premio + 10,
          texto: `${rival.apodo} tiene ${nombre} entera: +${premio} en cada turno.`,
        },
      ];
    const falta = casi.find((c) => c.jugadorId === rival.id && c.continente === e.continente);
    return falta
      ? [
          {
            peso: premio,
            texto: `A ${rival.apodo} le falta ${MAPA[falta.falta].nombre} para tener ${nombre} entera (+${premio}).`,
          },
        ]
      : [];
  });
  return avisos.sort((a, b) => b.peso - a.peso)[0]?.texto ?? null;
}

/**
 * Lo que ha pasado desde que terminé mi turno anterior: lo que he perdido y si algún rival se ha
 * hecho con un continente. O null si no ha sido nada o ya he dado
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
  const desdeEntonces = eventos.slice(anterior + 1);
  const conquistas = desdeEntonces.filter((e) => e.tipo === 'conquista');
  const apodo = (id: JugadorId) => jugadorDe(vista, id)?.apodo ?? '';
  const perdidos = conquistas
    .filter((e) => e.defensor === yo)
    .map(({ destino, jugadorId }) => {
      // Si después se lo ha quitado otra persona, en el mapa ya se ve de otro color.
      const ultima = conquistas.findLast((e) => e.destino === destino)!;
      const ahora = ultima.jugadorId === jugadorId ? '' : `, ahora de ${apodo(ultima.jugadorId)}`;
      return `${MAPA[destino].nombre} (${apodo(jugadorId)}${ahora})`;
    });
  const partes = [
    perdidos.length ? `Has perdido ${listar(perdidos)}.` : null,
    avisoContinentes(desdeEntonces, vista),
  ].filter((parte) => parte !== null);
  return partes.length ? partes.join(' ') : null;
}

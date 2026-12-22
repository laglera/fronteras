import {
  MAPA,
  type Evento,
  type InformeCombate,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import type { Jugada, ResultadoMapa } from '../mapa/Mapamundi';
import type { EntradaCronica } from '../red/tipos';
import { enumerar, plural, pronombre, tropas } from '../textos';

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
    case 'combate': {
      const { atacante, origen, destino } = evento.informe;
      return { jugadorId: atacante, origen, destino };
    }
    case 'movimiento':
      return { jugadorId: evento.jugadorId, origen: evento.origen, destino: evento.destino };
    case 'reclutamiento':
    case 'fortificacion':
      return { jugadorId: evento.jugadorId, origen: null, destino: evento.territorio };
    default:
      return null;
  }
}

/** Resultado de un ataque propio, para enseñarlo junto al territorio. */
export function resultadoDe(i: InformeCombate): ResultadoMapa {
  const lo = pronombre(i.destino);
  const { nombre } = MAPA[i.destino];
  const faltaron = i.guarnicionNecesaria - i.supervivientes;
  const { titulo, texto } = {
    conquista: {
      titulo: `Has conquistado ${nombre}`,
      texto: `Pierdes ${tropas(i.bajasAtacante)}. ${i.supervivientes === 1 ? 'Queda' : 'Quedan'} ${i.supervivientes} allí.`,
    },
    victoriaSinOcupacion: {
      titulo: `Has vencido, pero no te quedas ${nombre}`,
      texto: `${faltaron === 1 ? 'Te faltó 1 tropa' : `Te faltaron ${faltaron} tropas`} para controlar${lo}.`,
    },
    derrota: {
      titulo: `Te han rechazado en ${nombre}`,
      texto: `Pierdes ${tropas(i.bajasAtacante)} y el defensor, ${i.bajasDefensor}.`,
    },
  }[i.resultado];
  return { territorio: i.destino, titulo, texto, bueno: i.resultado === 'conquista' };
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
 * Lo que me ha pasado desde que terminé mi turno anterior, con lo más grave primero, o null si no
 * ha pasado nada o ya he dado alguna orden en este.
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

  const nombre = (id: TerritorioId) => MAPA[id].nombre;
  const perdidos = new Map<TerritorioId, string>();
  const ataques: InformeCombate[] = [];
  let capital: TerritorioId | null = null;
  let hambre: number | null = null;
  for (const e of eventos.slice(anterior + 1)) {
    if (e.tipo === 'capitalPerdida' && e.jugadorId === yo) capital = e.territorio;
    if (e.tipo === 'hambre' && e.jugadorId === yo) hambre = e.tropasPerdidas;
    if (e.tipo === 'revuelta' && e.jugadorId === yo) perdidos.set(e.territorio, 'se ha rebelado');
    if (e.tipo !== 'combate' || e.informe.defensor !== yo) continue;
    if (e.informe.resultado === 'conquista')
      perdidos.set(e.informe.destino, jugadorDe(vista, e.informe.atacante)?.apodo ?? '');
    else ataques.push(e.informe);
  }

  const frases: string[] = [];
  if (perdidos.size) {
    const ordenados = [...perdidos].sort(([a], [b]) => Number(b === capital) - Number(a === capital));
    const partes = ordenados.map(
      ([id, causa]) => `${id === capital ? 'tu capital, ' : ''}${nombre(id)} (${causa})`,
    );
    frases.push(`Has perdido ${listar(partes)}.`);
  }
  if (hambre !== null)
    frases.push(
      hambre
        ? `Sin comida, ${plural(hambre, 'tropa menos', 'tropas menos')} y baja la lealtad.`
        : 'Sin comida, baja la lealtad.',
    );
  // Lo que se ha perdido después de resistir ya está dicho.
  const resistidos = ataques.filter((i) => !perdidos.has(i.destino));
  const [peor] = resistidos.toSorted(
    (a, b) => Number(b.resultado !== 'derrota') - Number(a.resultado !== 'derrota'),
  );
  const donde = [...new Set(resistidos.map((i) => i.destino))];
  if (peor && donde.length === 1) {
    const quien = jugadorDe(vista, peor.atacante)?.apodo ?? '';
    const quedan = vista.territorios[peor.destino].tropas;
    frases.push(
      `${quien} te ha atacado en ${nombre(peor.destino)}: ${quedan === 1 ? 'queda 1 tropa' : `quedan ${quedan} tropas`}.`,
    );
  } else if (peor)
    frases.push(
      `Te han atacado en ${listar([peor.destino, ...donde.filter((id) => id !== peor.destino)].map(nombre))}.`,
    );
  return frases.join(' ') || null;
}

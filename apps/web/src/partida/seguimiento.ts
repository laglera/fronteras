import { MAPA, type Evento, type InformeCombate, type VistaPartida } from '@fronteras/shared';
import type { Jugada, ResultadoMapa } from '../mapa/Mapamundi';
import type { EntradaCronica } from '../red/tipos';
import { pronombre, tropas } from '../textos';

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

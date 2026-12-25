import {
  BALANCE,
  CONTINENTES,
  MAPA,
  territoriosParaGanar,
  type Evento,
  type JugadorId,
  type Resultado,
  type TerritorioId,
  type TipoMensajeRapido,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from './jugadores';

/** Por qué ha acabado la partida, según cuántos la empezaron. */
export const motivoFinal = (motivo: Resultado['motivo'], cuantos: number): string =>
  motivo === 'dominio' ? `Ha llegado a ${territoriosParaGanar(cuantos)} territorios.` : MOTIVOS[motivo];

const MOTIVOS: Record<Exclude<Resultado['motivo'], 'dominio'>, string> = {
  ultimoEnPie: 'Es el único jugador que conserva territorios.',
  rondas: `Al acabar la ronda ${BALANCE.partida.rondas} nadie tiene más territorios. A igual número, deciden las tropas.`,
  empate: 'Los primeros han acabado igualados en territorios y en tropas.',
};

export const SIN_ATAQUES = 'En la primera ronda no se puede atacar.';
export const GUARNICION = `En cada territorio se quedan siempre ${BALANCE.partida.guarnicion} tropas.`;

/** Todavía no se puede atacar a nadie. */
export const sinAtaques = ({ ronda }: Pick<VistaPartida, 'ronda'>) =>
  ronda <= BALANCE.partida.rondasSinAtaques;

const lugar = (id: TerritorioId) => MAPA[id].nombre;
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const tropas = (n: number) => plural(n, 'tropa', 'tropas');
/** «Brasil, Magreb e India»; «Brasil, Perú y Bolivia, y Magreb» */
export const enumerar = (partes: readonly string[]) => {
  const coma = partes.some((parte) => parte.includes(' y ')) ? ',' : '';
  return partes.reduce((lista, parte, i) => {
    if (i === 0) return parte;
    if (i < partes.length - 1) return `${lista}, ${parte}`;
    return `${lista}${coma} ${/^h?i(?![ae])/i.test(parte) ? 'e' : 'y'} ${parte}`;
  }, '');
};
export const faltanTropas = (n: number) => (n === 1 ? 'Te falta 1 tropa' : `Te faltan ${n} tropas`);

export function textoMensajeRapido(tipo: TipoMensajeRapido, nombreDestino: string | null): string {
  switch (tipo) {
    case 'alianza':
      return '¿Alianza?';
    case 'cuidado':
      return `Cuidado con ${nombreDestino ?? '…'}`;
    case 'gracias':
      return 'Gracias';
    case 'arrepentiras':
      return 'Te arrepentirás';
  }
}

/** De quién es el suceso, para enseñar su símbolo. */
export function autorDe(evento: Evento): JugadorId | null {
  switch (evento.tipo) {
    case 'mensajeRapido':
      return evento.de;
    case 'pactoCancelado':
    case 'pactoTraicionado':
      return evento.por;
    case 'pactoPropuesto':
    case 'propuestaCaducada':
      return evento.propuesta.de;
    case 'pactoRechazado':
      return evento.propuesta.para;
    case 'pactoFirmado':
    case 'pactoTerminado':
      return evento.pacto.jugadores[0];
    case 'partidaIniciada':
      return null;
    case 'partidaTerminada':
      return evento.resultado.ganador;
    default:
      return evento.jugadorId;
  }
}

/** Texto de un suceso para la crónica; null si no merece una línea propia. */
export function textoEvento(evento: Evento, vista: VistaPartida): string | null {
  const nombre = (id: JugadorId) => jugadorDe(vista, id)?.apodo ?? 'Alguien';
  /** «Has movido» / «Ana ha movido» */
  const ha = (id: JugadorId) => (id === vista.yo ? 'Has' : `${nombre(id)} ha`);
  const con = (id: JugadorId) => (id === vista.yo ? 'contigo' : `con ${nombre(id)}`);

  switch (evento.tipo) {
    case 'partidaIniciada':
      return `Empieza la partida. Orden: ${evento.orden.map(nombre).join(', ')}.`;
    case 'turnoIniciado': {
      const mio = evento.jugadorId === vista.yo;
      return `${mio ? 'Tu turno: recibes' : `Turno de ${nombre(evento.jugadorId)}: recibe`} ${tropas(evento.tropas)}.`;
    }
    case 'turnoTerminado':
      return null;
    case 'refuerzo':
      return `${ha(evento.jugadorId)} reforzado ${lugar(evento.territorio)} con ${tropas(evento.tropas)}${evento.automatica && evento.jugadorId === vista.yo ? ' al terminar el turno' : ''}.`;
    case 'movimiento':
      return `${ha(evento.jugadorId)} movido ${tropas(evento.tropas)} de ${lugar(evento.origen)} a ${lugar(evento.destino)}.`;
    case 'conquista': {
      const { jugadorId, defensor, enviadas } = evento;
      const [donde, origen] = [lugar(evento.destino), lugar(evento.origen)];
      const con = `desde ${origen} con ${tropas(enviadas)}`;
      // «Ana te ha quitado Brasil», «Ana le ha quitado Brasil a Leo».
      if (defensor === vista.yo) return `${nombre(jugadorId)} te ha quitado ${donde} ${con}.`;
      return `${jugadorId === vista.yo ? 'Le has' : `${nombre(jugadorId)} le ha`} quitado ${donde} a ${nombre(defensor)} ${con}.`;
    }
    case 'continenteCompleto': {
      const { nombre: continente } = CONTINENTES[evento.continente];
      const premio = `+${BALANCE.continentes[evento.continente]} por turno`;
      return evento.jugadorId === vista.yo
        ? `¡${continente} es tuya! ${premio}.`
        : `${nombre(evento.jugadorId)} tiene ${continente} entera: ${premio}.`;
    }
    case 'continenteCasi':
      return `${evento.jugadorId === vista.yo ? 'Te' : `A ${nombre(evento.jugadorId)} le`} falta ${lugar(evento.falta)} para tener ${CONTINENTES[evento.continente].nombre} entera.`;
    case 'jugadorEliminado':
      return `${ha(evento.jugadorId)} quedado sin territorios.`;
    case 'pactoPropuesto':
      return evento.propuesta.de === vista.yo
        ? `Has propuesto una alianza a ${nombre(evento.propuesta.para)}.`
        : `${nombre(evento.propuesta.de)} te propone una alianza.`;
    case 'pactoRechazado':
      return evento.propuesta.para === vista.yo
        ? `Has rechazado la propuesta de ${nombre(evento.propuesta.de)}.`
        : `${nombre(evento.propuesta.para)} ha rechazado tu propuesta.`;
    case 'propuestaCaducada':
      return `Ha caducado la propuesta de alianza entre ${nombre(evento.propuesta.de)} y ${nombre(evento.propuesta.para)}.`;
    case 'pactoFirmado': {
      const [a, b] = evento.pacto.jugadores;
      return `Alianza entre ${nombre(a)} y ${nombre(b)} hasta que acabe la ronda ${evento.pacto.hastaRonda}.`;
    }
    case 'pactoCancelado':
    case 'pactoTraicionado': {
      const otro = evento.pacto.jugadores.find((j) => j !== evento.por) ?? evento.por;
      return evento.tipo === 'pactoCancelado'
        ? `${ha(evento.por)} cancelado la alianza ${con(otro)}. Vale hasta el final de la ronda ${evento.pacto.hastaRonda}.`
        : `¡Traición! ${ha(evento.por)} roto la alianza ${con(otro)}.`;
    }
    case 'pactoTerminado': {
      const [a, b] = evento.pacto.jugadores;
      return `${evento.motivo === 'vencido' ? 'Ha terminado' : 'Se disuelve'} la alianza entre ${nombre(a)} y ${nombre(b)}.`;
    }
    case 'partidaTerminada':
      return evento.resultado.ganador
        ? `Fin de la partida. ${evento.resultado.ganador === vista.yo ? 'Has ganado' : `Gana ${nombre(evento.resultado.ganador)}`}.`
        : 'Fin de la partida: empate.';
    case 'mensajeRapido': {
      const destino = evento.destino;
      const dice = evento.de === vista.yo ? 'Tú' : nombre(evento.de);
      if (evento.mensaje === 'cuidado')
        return `${dice}: «${textoMensajeRapido('cuidado', destino && (destino === vista.yo ? 'ti' : nombre(destino)))}»`;
      const para = destino ? ` (a ${destino === vista.yo ? 'ti' : nombre(destino)})` : '';
      return `${dice}: «${textoMensajeRapido(evento.mensaje, null)}»${para}`;
    }
  }
}

/** 95 → «1:35». */
export const reloj = (segundos: number) =>
  `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;

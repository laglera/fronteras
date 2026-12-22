import {
  MAPA,
  type Evento,
  type JugadorId,
  type Resultado,
  type Terreno,
  type TerritorioId,
  type TipoMensajeRapido,
  type TipoPacto,
  type VistaPartida,
} from '@fronteras/shared';
import { jugadorDe } from './jugadores';

export const NOMBRE_TERRENO: Record<Terreno, string> = {
  llanura: 'Llanura',
  costa: 'Costa',
  bosque: 'Bosque',
  montana: 'Montaña',
};

export const NOMBRE_PACTO: Record<TipoPacto, string> = {
  noAgresion: 'No agresión',
  alianza: 'Alianza',
};

export const MOTIVO_FINAL: Record<Resultado['motivo'], string> = {
  dominio: 'Controla los territorios necesarios para dominar el mapa.',
  ultimoEnPie: 'Es el único jugador que conserva territorios.',
  puntos: 'Se ha jugado la última ronda y nadie tiene más puntos.',
  empate: 'Los primeros han acabado igualados en puntos, territorios y tropas.',
};

const lugar = (id: TerritorioId) => MAPA[id].nombre;
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const tropas = (n: number) => plural(n, 'tropa', 'tropas');
/** «Brasil, Sahel e Indonesia» */
export const enumerar = (partes: readonly string[]) =>
  partes.reduce((lista, parte, i) => {
    if (i === 0) return parte;
    if (i < partes.length - 1) return `${lista}, ${parte}`;
    return `${lista} ${/^h?i(?![ae])/i.test(parte) ? 'e' : 'y'} ${parte}`;
  }, '');
export const conSigno = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

const FEMENINOS: ReadonlySet<TerritorioId> = new Set<TerritorioId>([
  'no-f',
  'ne-b',
  'ne-c',
  'ne-e',
  'ne-f',
  'so-c',
  'so-e',
  'se-a',
  'se-b',
  'se-c',
  'se-d',
  'se-e',
]);
const PLURALES: ReadonlySet<TerritorioId> = new Set<TerritorioId>(['no-c', 'so-a']);
/** Pronombre para hablar de un territorio: «quedártela», «quedártelo», «quedártelos». */
export const pronombre = (id: TerritorioId) =>
  FEMENINOS.has(id) ? 'la' : PLURALES.has(id) ? 'los' : 'lo';

/** «Lo conquistas», «La conquistas»… */
export const pronombreInicial = (id: TerritorioId) => ({ la: 'La', lo: 'Lo', los: 'Los' })[pronombre(id)];
export const seQuedara = (id: TerritorioId) =>
  `${lugar(id)} se ${PLURALES.has(id) ? 'quedarán' : 'quedará'}`;

export const faltanTropas = (n: number) => (n === 1 ? 'Te falta 1 tropa' : `Te faltan ${n} tropas`);

export const entre = ({ min, max }: { min: number; max: number }) =>
  min === max ? `${min}` : `entre ${min} y ${max}`;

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
    case 'combate':
      return evento.informe.atacante;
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
  const de = (id: JugadorId) => (id === vista.yo ? 'tuyo' : `de ${nombre(id)}`);
  const con = (id: JugadorId) => (id === vista.yo ? 'contigo' : `con ${nombre(id)}`);

  switch (evento.tipo) {
    case 'partidaIniciada':
      return `Empieza la partida. Orden: ${evento.orden.map(nombre).join(', ')}.`;
    case 'turnoIniciado': {
      const quien =
        evento.jugadorId === vista.yo ? 'Tu turno' : `Turno de ${nombre(evento.jugadorId)}`;
      return `${quien}: ${conSigno(evento.oro)} de oro y ${conSigno(evento.comida)} de comida.`;
    }
    case 'turnoTerminado':
      return null;
    case 'capitalPerdida':
      return `${ha(evento.jugadorId)} perdido la capital, ${lugar(evento.territorio)}. Sin capital no hay suministro.`;
    case 'capitalTrasladada':
      return evento.jugadorId === vista.yo
        ? `${lugar(evento.territorio)} es tu nueva capital.`
        : `${lugar(evento.territorio)} es la nueva capital de ${nombre(evento.jugadorId)}.`;
    case 'revuelta':
      return `Revuelta en ${lugar(evento.territorio)}: deja de ser ${de(evento.jugadorId)} y pasa a ser neutral.`;
    case 'hambre':
      return `${ha(evento.jugadorId)} sufrido hambre: ${tropas(evento.tropasPerdidas)} menos y baja la lealtad.`;
    case 'reclutamiento':
      return `${ha(evento.jugadorId)} reclutado ${tropas(evento.tropas)} en ${lugar(evento.territorio)}.`;
    case 'fortificacion':
      return `${ha(evento.jugadorId)} fortificado ${lugar(evento.territorio)} hasta el nivel ${evento.nivel}.`;
    case 'movimiento':
      return `${ha(evento.jugadorId)} movido ${tropas(evento.tropas)} de ${lugar(evento.origen)} a ${lugar(evento.destino)}.`;
    case 'combate': {
      const i = evento.informe;
      // «Ana te ha atacado en Brasil», «Ana ha atacado a Leo en Brasil», «Ana ha atacado Brasil».
      const quien = i.defensor === vista.yo ? `${nombre(i.atacante)} te ha` : ha(i.atacante);
      const donde = !i.defensor
        ? lugar(i.destino)
        : `${i.defensor === vista.yo ? '' : `a ${nombre(i.defensor)} `}en ${lugar(i.destino)}`;
      const inicio = `${quien} atacado ${donde} desde ${lugar(i.origen)} con ${tropas(i.enviadas)}`;
      if (i.resultado === 'conquista')
        return `${inicio} y ${pronombre(i.destino)} ${i.atacante === vista.yo ? 'has' : 'ha'} ocupado con ${i.supervivientes}.`;
      if (i.resultado === 'victoriaSinOcupacion')
        return `${inicio}. Victoria sin ocupación: ${plural(i.supervivientes, 'superviviente', 'supervivientes')} de ${i.guarnicionNecesaria} necesarios.`;
      return `${inicio} y ${i.atacante === vista.yo ? 'has' : 'ha'} sido rechazado. Bajas: ${i.bajasAtacante} del atacante y ${i.bajasDefensor} del defensor.`;
    }
    case 'jugadorEliminado':
      return `${ha(evento.jugadorId)} quedado sin territorios.`;
    case 'pactoPropuesto':
      return evento.propuesta.de === vista.yo
        ? `Has propuesto a ${nombre(evento.propuesta.para)}: ${NOMBRE_PACTO[evento.propuesta.tipo].toLowerCase()}.`
        : `${nombre(evento.propuesta.de)} te propone: ${NOMBRE_PACTO[evento.propuesta.tipo].toLowerCase()}.`;
    case 'pactoRechazado':
      return evento.propuesta.para === vista.yo
        ? `Has rechazado la propuesta de ${nombre(evento.propuesta.de)}.`
        : `${nombre(evento.propuesta.para)} ha rechazado tu propuesta.`;
    case 'propuestaCaducada':
      return `Ha caducado la propuesta entre ${nombre(evento.propuesta.de)} y ${nombre(evento.propuesta.para)}.`;
    case 'pactoFirmado': {
      const [a, b] = evento.pacto.jugadores;
      return `Pacto firmado entre ${nombre(a)} y ${nombre(b)}: ${NOMBRE_PACTO[evento.pacto.tipo].toLowerCase()} hasta la ronda ${evento.pacto.hastaRonda}.`;
    }
    case 'pactoCancelado':
    case 'pactoTraicionado': {
      const otro = evento.pacto.jugadores.find((j) => j !== evento.por) ?? evento.por;
      return evento.tipo === 'pactoCancelado'
        ? `${ha(evento.por)} cancelado el pacto ${con(otro)}. Vale hasta el final de la ronda ${evento.pacto.hastaRonda}.`
        : `¡Traición! ${ha(evento.por)} roto el pacto ${con(otro)}.`;
    }
    case 'pactoTerminado': {
      const [a, b] = evento.pacto.jugadores;
      return `${evento.motivo === 'vencido' ? 'Ha vencido' : 'Se disuelve'} el pacto entre ${nombre(a)} y ${nombre(b)}.`;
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

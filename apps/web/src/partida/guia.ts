import {
  BALANCE,
  MAPA,
  VECINOS,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { Enfoque } from '../mapa/Capas';
import { jugadorDe } from '../jugadores';
import { plural, pronombre, seQuedara, tropas } from '../textos';
import {
  destinosDe,
  fortificables,
  motivoPactos,
  motivoVacio,
  origenesDe,
  origenesHacia,
} from './pasos';
import { fraseAtaque } from './pronostico';
import type { Turno } from './useTurno';

/*
 * Lo que se dice y se destaca en cada momento del turno propio.
 */

const nombre = (id: TerritorioId) => MAPA[id].nombre;

/** Socio con el que un pacto impide atacar `id`, y cuántos pactos hay con él. */
export function socioDe(vista: VistaPartida, id: TerritorioId) {
  const { dueno } = vista.territorios[id];
  if (!dueno || dueno === vista.yo) return null;
  const pactos = vista.pactos.filter(
    (p) => p.jugadores.includes(vista.yo) && p.jugadores.includes(dueno),
  ).length;
  return pactos ? { apodo: jugadorDe(vista, dueno)?.apodo ?? '', pactos } : null;
}

type Situacion = Pick<Turno, 'mio' | 'paso' | 'foco' | 'opciones' | 'borrador' | 'libres'>;

export function enfoqueDe(turno: Situacion): Enfoque {
  const { mio, paso, foco, opciones, borrador, libres } = turno;
  const { origen, destino, mirado } = foco;
  const activos = (): readonly TerritorioId[] => {
    if (!mio || (origen && destino)) return [];
    if (origen) return destinosDe(opciones, paso, origen);
    if (destino) return origenesHacia(opciones, paso, destino);
    if (paso !== 'reclutar') return origenesDe(opciones, paso);
    if (libres.total > 0) return [...opciones.keys()].filter((id) => libres.en(id) > 0);
    return borrador.size ? [...borrador.keys()] : fortificables(opciones);
  };
  return { activos: new Set(activos()), atenuar: mio, origen, destino, mirado };
}

/** Qué significa el brillo, para quien usa un lector de pantalla. */
export function significado({ paso, foco: { origen, destino } }: Pick<Turno, 'paso' | 'foco'>) {
  if (paso === 'reclutar') return 'puedes reclutar aquí';
  if (paso === 'atacar') return origen && !destino ? 'puedes atacarlo' : 'puedes atacar desde aquí';
  return origen ? 'puedes mover tropas aquí' : 'puedes mover sus tropas';
}

export interface Frase {
  titulo: string;
  detalle: string | null;
  /** Añadido al detalle si sobra sitio. */
  cifras?: string;
  /** El detalle avisa de algo que conviene no pasar por alto. */
  grave?: boolean;
}

export const HAMBRE = 'Te faltará comida: perderás tropas y lealtad.';

/** Si lo que impide reclutar más es el oro, porque en algún territorio todavía cabrían tropas. */
const faltaOro = ({ oroLibre, topes, borrador }: Turno) =>
  oroLibre < BALANCE.reclutar.oroPorTropa &&
  [...topes].some(([id, tope]) => tope > (borrador.get(id) ?? 0));

/** Cuántas tropas pueden salir de un territorio y por qué no todas. */
function cuantasSalen(
  vista: VistaPartida,
  { maximo }: Turno,
  origen: TerritorioId,
  verbo: 'enviar' | 'mover',
): string {
  const { agotadas } = vista.territorios[origen];
  const salen = `Puedes ${verbo} ${maximo === 1 ? '1 tropa' : `hasta ${maximo} tropas`}.`;
  if (agotadas === 0) return `${salen} Siempre debe quedarse 1.`;
  return `${salen} ${agotadas === 1 ? 'La otra ya ha actuado' : `Las otras ${agotadas} ya han actuado`}.`;
}

export function fraseDe(vista: VistaPartida, turno: Turno, previa: VistaPreviaCombate | null): Frase {
  const { paso, foco, opciones, nota, marcadas, libres, cantidad } = turno;
  const pasaraHambre = jugadorDe(turno.prevista, vista.yo)?.prevision.hambre ?? false;
  const { origen, destino, mirado } = foco;
  if (mirado && !(paso === 'reclutar' && opciones.has(mirado)))
    return { titulo: nombre(mirado), detalle: null };
  const vacio = motivoVacio(vista, opciones, paso);
  if (paso === 'reclutar') {
    const aviso = nota ?? (pasaraHambre ? HAMBRE : null);
    const detalle = aviso ?? `Cada toque suma 1 tropa y cuesta ${BALANCE.reclutar.oroPorTropa} de oro.`;
    const grave = aviso !== null;
    if (libres.total > 0)
      return {
        titulo: marcadas
          ? `Puedes reclutar ${tropas(libres.total)} más.`
          : `Puedes reclutar ${tropas(libres.total)}.${mirado ? '' : ' Toca tus territorios.'}`,
        detalle,
        grave,
      };
    if (marcadas)
      return {
        titulo: `${plural(marcadas, 'tropa marcada', 'tropas marcadas')}: ${faltaOro(turno) ? 'no te queda oro para más' : 'ya no caben más'}.`,
        detalle: aviso,
        grave,
      };
    if (vacio) return { titulo: vacio, detalle: aviso ?? 'Pasa al ataque.', grave };
    return {
      titulo: 'Ya no caben más tropas nuevas en este turno.',
      detalle: aviso ?? 'Aún puedes fortificar: toca un territorio.',
      grave,
    };
  }

  if (origen && destino) {
    const t = vista.territorios[origen];
    const quedan = t.tropas - cantidad;
    const aviso =
      quedan < t.guarnicion
        ? {
            detalle: `${seQuedara(origen)} sin control suficiente.`,
            cifras: `${quedan === 1 ? 'Queda 1 tropa' : `Quedan ${quedan} tropas`} y hacen falta ${t.guarnicion}.`,
            grave: true,
          }
        : null;
    if (paso === 'atacar')
      return {
        titulo: previa ? fraseAtaque(previa, destino) : 'Este ataque ya no es posible.',
        detalle: t.agotadas > 0 ? cuantasSalen(vista, turno, origen, 'enviar') : null,
        ...aviso,
      };
    return {
      titulo: `${cantidad === 1 ? 'Pasará' : 'Pasarán'} ${tropas(cantidad)} a ${nombre(destino)}.`,
      detalle: 'No podrán hacer nada más en este turno.',
      ...aviso,
    };
  }

  const grave = nota !== null;
  if (paso === 'atacar') {
    if (origen)
      return {
        titulo: `Elige a quién atacas desde ${nombre(origen)}.`,
        detalle: cuantasSalen(vista, turno, origen, 'enviar'),
      };
    if (destino)
      return { titulo: `Elige desde dónde atacas ${nombre(destino)}.`, detalle: 'Brillan los territorios que llegan.' };
    if (vacio) return { titulo: vacio, detalle: nota ?? 'Ahora mueve tropas a tus fronteras.', grave };
    return { titulo: 'Elige desde dónde atacas.', detalle: nota ?? 'Brillan los territorios que pueden atacar.', grave };
  }
  if (origen)
    return {
      titulo: `Elige adónde van las tropas de ${nombre(origen)}.`,
      detalle: cuantasSalen(vista, turno, origen, 'mover'),
    };
  if (vacio) return { titulo: vacio, detalle: nota ?? 'Ya puedes terminar el turno.', grave };
  return {
    titulo: 'Refuerza tus fronteras: elige de dónde salen las tropas.',
    detalle: nota ?? 'Si no quieres mover, termina el turno.',
    grave,
  };
}

/** Por qué no sirve en este paso el territorio que se ha tocado, o null si sirve. */
export function motivoDe(vista: VistaPartida, turno: Turno, id: TerritorioId): string | null {
  const { paso, opciones, libres, borrador, topes } = turno;
  const propias = opciones.get(id);
  if (paso === 'reclutar') {
    if (!propias) return 'Solo puedes reclutar en tus territorios.';
    if (libres.en(id) > 0) return null;
    if (propias.reclutar.motivo?.codigo === 'sinSuministro')
      return 'Aislado de tu capital: aquí no puedes reclutar.';
    if (propias.reclutar.motivo) return propias.reclutar.motivo.mensaje;
    return (borrador.get(id) ?? 0) >= (topes.get(id) ?? 0)
      ? 'Aquí ya no caben más: el tope es la mitad de su población.'
      : 'No te queda oro para más tropas.';
  }
  if (paso === 'mover')
    return propias
      ? (propias.mover.motivo?.mensaje ?? null)
      : 'Solo puedes mover tropas entre tus territorios.';
  if (propias) return propias.atacar.motivo?.mensaje ?? motivoPactos(opciones, id);
  const socio = socioDe(vista, id);
  if (socio)
    return socio.pactos > 1
      ? `Tienes dos pactos con ${socio.apodo}: para atacar, rompe los dos.`
      : `Tienes un pacto con ${socio.apodo}.`;
  const cerca = VECINOS[id].filter((v) => opciones.has(v));
  if (!cerca.length) return 'No tienes ningún territorio conectado con él.';
  const { motivo } = opciones.get(cerca[0]!)!.atacar;
  if (motivo && motivo.codigo !== 'tropasInsuficientes') return motivo.mensaje;
  return `${cerca.map(nombre).join(' y ')} ${cerca.length === 1 ? 'está' : 'están'} al lado, pero sin tropas libres para atacar${pronombre(id)}.`;
}

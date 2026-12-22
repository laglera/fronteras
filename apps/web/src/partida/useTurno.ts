import {
  BALANCE,
  MAPA,
  type Accion,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { jugadorDe } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { tropas } from '../textos';
import {
  ajustar,
  conBorrador,
  costeDe,
  cupo,
  marcadas,
  poner,
  sumar,
  topesDe,
  type Borrador,
} from './borrador';
import {
  avanzarA,
  destinosDe,
  haActuado,
  motivoVacio,
  opcionesPropias,
  origenesHacia,
  type Opciones,
  type Paso,
} from './pasos';

/** Lo que se ha tocado en el mapa. */
export interface Foco {
  origen: TerritorioId | null;
  destino: TerritorioId | null;
  /** Territorio del que se enseña la información. */
  mirado: TerritorioId | null;
}

const SIN_FOCO: Foco = { origen: null, destino: null, mirado: null };

/**
 * Con tropas marcadas, se reclutan solas cuando queda este tiempo: lo que tarda cada compra, que
 * espera a la respuesta de la anterior, y un colchón. En una red normal cada una tarda menos de
 * 100 ms; con 800 ms de ida y vuelta, cuatro tardan 3,3 s de los 6,2 s reservados. En el colchón
 * cabe además volver a entrar tras un corte, que tarda algo más de 1 s.
 */
export const MARGEN_ENVIO = { fijoMs: 3_000, porTerritorioMs: 800 } as const;
/** Pausa tras el último toque, ya dentro del margen, para no comprar las tropas de una en una. */
const PAUSA_ENVIO_MS = 600;

/** Acción que se espera del servidor y lo que se hará después si la acepta. */
interface Envio {
  accion: Accion;
  /** Turno en el que se dio. */
  numero: number;
  /** Acciones cumplidas antes de enviarla. */
  cumplidas: number;
  luego: Luego | null;
  /** Lo marcado antes de darla, si para darla se ha quitado algo. */
  devolver?: Borrador;
}

/** «seguir» compra lo marcado sin cambiar de paso, porque se acaba el tiempo. */
type Luego = 'atacar' | 'terminar' | 'seguir';

interface EstadoTurno {
  numero: number;
  mio: boolean;
  paso: Paso;
  foco: Foco;
  /** null: la cantidad propuesta. */
  cantidad: number | null;
  borrador: Borrador;
  /** Aviso breve del paso: por qué se ha saltado otro o qué orden no se ha hecho. */
  nota: string | null;
  envio: Envio | null;
  /** Lo que quedó marcado y sin comprar al acabar el turno. */
  sinReclutar: Borrador;
}

/** Al llegar el turno, al recargar la página en mitad de él o al relevar al bot que lo jugaba. */
function empezar(vista: VistaPartida, opciones: Opciones, mio: boolean): EstadoTurno {
  // Quien ya ha atacado o movido no vuelve al paso 1 sin pedirlo.
  const retomado = haActuado(vista);
  const { paso, saltado } = avanzarA(vista, opciones, retomado ? 'atacar' : 'reclutar');
  const puedeReclutar = retomado && motivoVacio(vista, opciones, 'reclutar') === null;
  const nota = puedeReclutar ? 'Para reclutar más, vuelve al paso 1.' : saltado;
  return {
    numero: vista.turno.numero,
    mio,
    paso,
    foco: SIN_FOCO,
    cantidad: null,
    borrador: new Map(),
    nota: mio ? nota : null,
    envio: null,
    sinReclutar: new Map(),
  };
}

/** El foco, sin lo que haya dejado de ser posible desde que se eligió. */
function focoPosible(foco: Foco, opciones: Opciones, paso: Paso): Foco {
  const { origen, destino, mirado } = foco;
  if (paso === 'reclutar') return { ...SIN_FOCO, mirado };
  if (!origen) {
    const alcanzable = destino && origenesHacia(opciones, paso, destino).length > 0;
    return { ...foco, destino: alcanzable ? destino : null };
  }
  const destinos = destinosDe(opciones, paso, origen);
  if (!destinos.length) return { ...SIN_FOCO, mirado };
  return { ...foco, destino: destino && destinos.includes(destino) ? destino : null };
}

export type Turno = ReturnType<typeof useTurno>;

/** El turno propio, paso a paso: qué se ha elegido, qué está sin enviar y qué se espera. */
export function useTurno(cliente: ClientePartida, estado: EstadoCliente, vista: VistaPartida) {
  const consultas = useConsultas();
  const sustituido = estado.sala?.participantes.find((p) => p.id === vista.yo)?.sustituidoPorBot;
  const mio = vista.turno.jugadorId === vista.yo && !sustituido;
  const opciones = useMemo(() => opcionesPropias(consultas, vista), [consultas, vista]);

  const [guardado, setTurno] = useState(() => empezar(vista, opciones, mio));
  let turno = guardado;
  if (turno.numero !== vista.turno.numero || turno.mio !== mio) {
    const { borrador, envio, sinReclutar, mio: era } = turno;
    const { mirado } = turno.foco;
    turno = {
      ...empezar(vista, opciones, mio),
      // La última compra puede estar aún en camino: hasta su respuesta no se sabe qué ha faltado.
      envio: envio?.accion.tipo === 'reclutar' ? envio : null,
      sinReclutar: era ? sumar(sinReclutar, borrador) : mio ? new Map() : sinReclutar,
    };
    // Quien mira un territorio en el turno de otro no lo pierde porque pase al siguiente. Lo tocado
    // al reclutar sí: taparía lo que hacen los demás y lo que haya quedado sin comprar.
    if (!mio && !era) turno.foco = { ...SIN_FOCO, mirado };
    setTurno(turno);
  }
  const cambiar = (cambios: Partial<EstadoTurno>) => setTurno((t) => ({ ...t, ...cambios }));

  const { paso, envio } = turno;
  const pendiente = estado.pendiente.accion !== null;
  const ocupado = estado.conexion !== 'conectado' || pendiente || envio !== null;

  const oro = jugadorDe(vista, vista.yo)?.oro ?? 0;
  // Lo que cuesta una fortificación pedida deja de estar disponible sin esperar la respuesta.
  const reservado = envio?.accion.tipo === 'fortificar' ? BALANCE.fortificar.oroPorNivel : 0;
  const borrador = useMemo(
    () => ajustar(turno.borrador, opciones, oro - reservado),
    [turno.borrador, opciones, oro, reservado],
  );
  const libres = useMemo(
    () => cupo(opciones, borrador, oro - reservado),
    [opciones, borrador, oro, reservado],
  );
  const topes = useMemo(() => topesDe(consultas, vista), [consultas, vista]);
  const prevista = useMemo(
    () => conBorrador(consultas, vista, borrador),
    [consultas, vista, borrador],
  );
  const nota = turno.nota ?? (envio ? null : notaDePerdidas(turno, marcadas(borrador)));
  const foco = focoPosible(turno.foco, opciones, paso);
  const { origen, destino } = foco;

  const maximo = (origen && paso !== 'reclutar' && opciones.get(origen)?.[paso].maximo) || 0;
  const cantidad = Math.min(maximo, turno.cantidad ?? cantidadPropuesta());
  function cantidadPropuesta(): number {
    if (paso !== 'mover' || !origen) return maximo;
    // Al mover se propone lo que sobra, para no perder el control del origen sin querer.
    const t = vista.territorios[origen];
    return Math.max(1, t.tropas - t.guarnicion);
  }

  // ---------- Envíos ----------

  const lanzar = (accion: Accion, luego: Envio['luego'] = null): boolean => {
    const { cumplidas } = cliente.estado();
    const { numero } = turno;
    const enviada = cliente.accion(accion);
    if (enviada) cambiar({ envio: { accion, numero, cumplidas, luego } });
    else cambiar({ envio: null, nota: notaDeFallo(accion, borrador) });
    return enviada;
  };
  /** Tropas de ese mismo territorio que hay que dejar de marcar para que llegue el oro. */
  const fortificacion = (id: TerritorioId) => {
    const falta = BALANCE.fortificar.oroPorNivel - (oro - reservado - costeDe(borrador));
    const aqui = borrador.get(id) ?? 0;
    const quita = Math.max(0, Math.ceil(falta / BALANCE.reclutar.oroPorTropa));
    if (quita <= aqui) return { quita, falta: 0 };
    return { quita: 0, falta: falta - aqui * BALANCE.reclutar.oroPorTropa };
  };
  const ir = (nuevo: Paso) => {
    const { paso: siguiente, saltado } = avanzarA(vista, opciones, nuevo);
    cambiar({
      paso: siguiente,
      nota: saltado,
      foco: SIN_FOCO,
      cantidad: null,
      envio: null,
      borrador: new Map(),
      sinReclutar: new Map(),
    });
  };
  /**
   * Envía el borrador, de territorio en territorio, y después hace `luego`. `caidas` es lo que ha
   * dejado de caber por el camino.
   */
  const vaciar = (pendientes: Borrador, luego: Luego, caidas = 0) => {
    const [primero] = pendientes;
    if (primero) lanzar({ tipo: 'reclutar', territorio: primero[0], tropas: primero[1] }, luego);
    else if (luego === 'terminar') lanzar({ tipo: 'terminarTurno' });
    else {
      if (luego === 'seguir')
        cambiar({ nota: 'Quedaba poco tiempo: se han reclutado solas las tropas marcadas.' });
      else ir(luego);
      if (caidas) cambiar({ nota: notaDeCaidas(caidas) });
    }
  };

  useLayoutEffect(() => {
    if (!envio || pendiente) return;
    const { accion, luego } = envio;
    const cumplida = estado.cumplidas !== envio.cumplidas;
    if (envio.numero !== turno.numero) {
      const { sinReclutar } = turno;
      const comprado = cumplida && accion.tipo === 'reclutar';
      cambiar({
        envio: null,
        sinReclutar: comprado
          ? poner(
              sinReclutar,
              accion.territorio,
              (sinReclutar.get(accion.territorio) ?? 0) - accion.tropas,
            )
          : sinReclutar,
      });
      return;
    }
    if (!cumplida) {
      cambiar({
        envio: null,
        nota: notaDeFallo(accion, borrador),
        ...(envio.devolver && { borrador: envio.devolver }),
        // Rechazada con el tiempo encima: insistir impediría comprar lo demás.
        ...(luego === 'seguir' &&
          accion.tipo === 'reclutar' && {
            borrador: poner(borrador, accion.territorio, 0),
            sinReclutar: sumar(turno.sinReclutar, new Map([[accion.territorio, accion.tropas]])),
          }),
      });
      return;
    }
    if (accion.tipo === 'reclutar') {
      const faltan = poner(turno.borrador, accion.territorio, 0);
      const resto = ajustar(faltan, opciones, oro);
      const caidas = new Map([...faltan].map(([id, n]) => [id, n - (resto.get(id) ?? 0)] as const));
      const sinReclutar = sumar(turno.sinReclutar, caidas);
      cambiar({ borrador: resto, sinReclutar, envio: null });
      if (luego) vaciar(resto, luego, marcadas(sinReclutar));
      return;
    }
    const movio = accion.tipo === 'atacar' || accion.tipo === 'mover';
    cambiar({ envio: null, ...(movio && { foco: SIN_FOCO, cantidad: null }) });
    // Solo cuenta la respuesta a lo enviado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envio, pendiente, estado.cumplidas]);

  // Lo marcado se compra antes de que venza el tiempo.
  const { finTurnoMs, desfaseMs } = estado;
  useEffect(() => {
    if (!mio || ocupado || !borrador.size || finTurnoMs === null) return;
    const restante = finTurnoMs - desfaseMs - Date.now();
    const margen = MARGEN_ENVIO.fijoMs + MARGEN_ENVIO.porTerritorioMs * borrador.size;
    const pausa = Math.min(PAUSA_ENVIO_MS, Math.max(0, restante / 4));
    const espera = setTimeout(() => {
      vaciar(borrador, 'seguir');
      cambiar({
        nota: `Queda poco tiempo: se ${marcadas(borrador) === 1 ? 'recluta' : 'reclutan'} ya ${tropas(marcadas(borrador))}.`,
      });
    }, Math.max(restante - margen, pausa));
    return () => clearTimeout(espera);
    // Las funciones cambian en cada dibujo, pero solo dependen de esto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mio, ocupado, borrador, finTurnoMs, desfaseMs]);

  // ---------- Toques en el mapa ----------

  const enfocar = (nuevo: Partial<Foco>) =>
    cambiar({
      foco: { ...SIN_FOCO, ...nuevo },
      cantidad: null,
      nota: null,
      borrador,
      sinReclutar: new Map(),
    });

  const elegir = (id: TerritorioId) => {
    if (envio) return;
    if (!mio) return enfocar({ mirado: foco.mirado === id ? null : id });
    if (paso === 'reclutar') {
      enfocar({ mirado: id });
      if (libres.en(id) > 0) cambiar({ borrador: poner(borrador, id, (borrador.get(id) ?? 0) + 1) });
      return;
    }
    if (id === origen) return enfocar({ origen });
    if (origen && destinosDe(opciones, paso, origen).includes(id))
      return enfocar({ origen, destino: id });
    if (!origen && destino && destinosDe(opciones, paso, id).includes(destino))
      return enfocar({ origen: id, destino });
    if (destinosDe(opciones, paso, id).length) return enfocar({ origen: id });
    const desde = paso === 'atacar' ? origenesHacia(opciones, paso, id) : [];
    if (desde.length) return enfocar({ origen: desde.length === 1 ? desde[0] : null, destino: id });
    enfocar({ mirado: id });
  };

  return {
    mio,
    paso,
    foco,
    nota,
    opciones,
    borrador,
    marcadas: marcadas(borrador),
    libres,
    /** Lo que cabe en cada territorio, haya oro o no. */
    topes,
    /** La partida contando ya las tropas marcadas. */
    prevista,
    /** Oro que queda descontando lo marcado. */
    oroLibre: oro - reservado - costeDe(borrador),
    cantidad,
    maximo,
    ocupado,
    elegir,
    alCantidad: (n: number) => cambiar({ cantidad: n }),
    quitar: (id: TerritorioId) =>
      cambiar({ borrador: poner(borrador, id, (borrador.get(id) ?? 0) - 1), nota: null }),
    deshacer: () => cambiar({ borrador: new Map(), foco: SIN_FOCO, nota: null }),
    /** Qué cuesta fortificar un territorio, además del oro: tropas marcadas en él o nada. */
    fortificacion,
    fortificar: (territorio: TerritorioId) => {
      const { quita } = fortificacion(territorio);
      if (!lanzar({ tipo: 'fortificar', territorio }) || !quita) return;
      setTurno((t) => ({
        ...t,
        borrador: poner(borrador, territorio, (borrador.get(territorio) ?? 0) - quita),
        envio: t.envio && { ...t.envio, devolver: borrador },
      }));
    },
    /** Vuelve a un paso ya dado, aunque no quede nada que hacer en él. */
    volver: (anterior: Paso) =>
      cambiar({ paso: anterior, nota: null, foco: SIN_FOCO, cantidad: null }),
    irAAtacar: () => vaciar(borrador, 'atacar'),
    irAMover: () => ir('mover'),
    terminar: () => vaciar(borrador, 'terminar'),
    confirmar: () => {
      if (origen && destino && paso !== 'reclutar')
        lanzar({ tipo: paso, origen, destino, tropas: cantidad });
    },
    /** Deshace lo último que se eligió. Devuelve false si no había nada elegido. */
    retroceder: (): boolean => {
      if (!foco.origen && !foco.destino && !foco.mirado) return false;
      if (!envio) enfocar({ origen: destino ? origen : null });
      return true;
    },
  };
}

/** Tropas marcadas que se han quedado fuera sin que nadie las quitara. */
function notaDePerdidas({ borrador, sinReclutar }: EstadoTurno, caben: number): string | null {
  const perdidas = marcadas(sinReclutar);
  if (perdidas)
    return `El turno acabó sin reclutar ${tropas(perdidas)} que tenías ${perdidas === 1 ? 'marcada' : 'marcadas'}.`;
  // Se ha gastado en otra pestaña o el territorio ha cambiado.
  const sobran = marcadas(borrador) - caben;
  return sobran > 0 ? notaDeCaidas(sobran) : null;
}

const notaDeCaidas = (n: number) =>
  `Ya no ${n === 1 ? 'cabe' : 'caben'} ${tropas(n)} de las que tenías marcadas.`;

function notaDeFallo(accion: Accion, borrador: Borrador): string | null {
  if (accion.tipo !== 'reclutar') return null;
  const inicio = `No se ha podido reclutar ${tropas(accion.tropas)} en ${MAPA[accion.territorio].nombre}.`;
  const resto = marcadas(poner(borrador, accion.territorio, 0));
  return resto ? `${inicio} Sigue marcado lo demás.` : inicio;
}

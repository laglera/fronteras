import { MAPA, type Accion, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useConsultas } from '../motor/consultas';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { jugadorDe } from '../jugadores';
import { tropas } from '../textos';
import {
  alcanza,
  conquistables,
  opcionesPropias,
  planesContra,
  planesDesde,
  type Opciones,
  type Plan,
} from './ordenes';

/** Tras dar una orden, el segundo toque de un doble clic caería en el mapa o en «Terminar turno». */
const PAUSA_ORDEN_MS = 500;

/** Acción que se espera del servidor. */
interface Envio {
  accion: Accion;
  /** Turno en el que se dio. */
  numero: number;
  /** Acciones cumplidas antes de enviarla. */
  cumplidas: number;
  /** El ataque para el que se refuerza el origen. */
  luego: Accion | null;
}

/** «enviar»: cuántas tropas van a un ataque, si son más de las que cuesta. */
type Paso = 'reforzar' | 'mover' | 'atacar' | 'enviar';

interface EstadoTurno {
  numero: number;
  mio: boolean;
  elegido: TerritorioId | null;
  /** De dónde sale el ataque, si se ha elegido, o las tropas que se mueven. */
  desde: TerritorioId | null;
  /** Lo que se ha elegido en la rueda. */
  paso: Paso | null;
  /** null: la cantidad propuesta. */
  cantidad: number | null;
  /** Por qué no se puede hacer lo que se acaba de tocar en la rueda. */
  motivo: string | null;
  nota: string | null;
  /** Se ha pedido terminar el turno con tropas sin reforzar. */
  dudando: boolean;
  /** Se ha tocado el recuadro de las tropas: se enseña dónde se pueden poner. */
  poniendo: boolean;
  envio: Envio | null;
}

const NADA = {
  elegido: null,
  desde: null,
  paso: null,
  cantidad: null,
  motivo: null,
  nota: null,
  dudando: false,
  poniendo: false,
} as const;

/** Lo que se está preparando, según lo que se ha tocado en el mapa. */
export type Orden =
  | { tipo: 'propio'; id: TerritorioId }
  | { tipo: 'reforzar'; id: TerritorioId; maximo: number }
  /** Falta tocar a quién se ataca desde un territorio propio. */
  | { tipo: 'apuntar'; origen: TerritorioId; destinos: readonly TerritorioId[] }
  | {
      tipo: 'atacar';
      id: TerritorioId;
      plan: Plan;
      planes: readonly Plan[];
      maximo: number;
      /** Se está eligiendo cuántas tropas se envían. */
      contando: boolean;
    }
  | { tipo: 'ajeno'; id: TerritorioId }
  | {
      tipo: 'mover';
      origen: TerritorioId;
      /** null: falta tocar adónde van. */
      destino: TerritorioId | null;
      destinos: readonly TerritorioId[];
      maximo: number;
    };

function ordenDe(
  { mio, elegido, desde, paso }: EstadoTurno,
  opciones: Opciones,
  planes: readonly Plan[],
): Orden | null {
  if (!elegido) return null;
  const propias = opciones.get(elegido);
  // En el turno de otra persona solo se mira y se negocia.
  if (!mio) return { tipo: propias ? 'propio' : 'ajeno', id: elegido };
  const origen = paso === 'mover' && desde ? opciones.get(desde) : undefined;
  if (desde && origen && !origen.mover.motivo) {
    const { destinos, maximo } = origen.mover;
    const destino = destinos.includes(elegido) ? elegido : null;
    return { tipo: 'mover', origen: desde, destino, destinos, maximo };
  }
  if (propias) {
    if (paso === 'reforzar' && propias.reforzar.maximo > 0)
      return { tipo: 'reforzar', id: elegido, maximo: propias.reforzar.maximo };
    const destinos = planesDesde(opciones, elegido).filter(alcanza).map((p) => p.destino);
    if (paso === 'atacar' && destinos.length) return { tipo: 'apuntar', origen: elegido, destinos };
    return { tipo: 'propio', id: elegido };
  }
  const plan = planes.find((p) => p.origen === desde) ?? planes[0];
  if (!plan) return { tipo: 'ajeno', id: elegido };
  const contando = paso === 'enviar' && alcanza(plan);
  return { tipo: 'atacar', id: elegido, plan, planes, maximo: plan.maximo, contando };
}

export type Turno = ReturnType<typeof useTurno>;

/** El turno propio: qué se ha elegido en el mapa, qué orden se prepara y cuál se espera. */
export function useTurno(cliente: ClientePartida, estado: EstadoCliente, vista: VistaPartida) {
  const consultas = useConsultas();
  const sustituido = estado.sala?.participantes.find((p) => p.id === vista.yo)?.sustituidoPorBot;
  const mio = vista.turno.jugadorId === vista.yo && !sustituido;
  const opciones = useMemo(() => opcionesPropias(consultas, vista), [consultas, vista]);

  const { numero } = vista.turno;
  const [guardado, setTurno] = useState<EstadoTurno>({ ...NADA, numero, mio, envio: null });
  let turno = guardado;
  if (turno.numero !== numero || turno.mio !== mio) {
    // Quien mira un territorio en el turno de otro no lo pierde porque pase al siguiente.
    const elegido = !mio && !turno.mio ? turno.elegido : null;
    turno = { ...NADA, elegido, numero, mio, envio: null };
    setTurno(turno);
  }
  const cambiar = (cambios: Partial<EstadoTurno>) => setTurno((t) => ({ ...t, ...cambios }));

  const { envio, elegido, desde } = turno;
  const pendiente = estado.pendiente.accion !== null;
  const ocupado = estado.conexion !== 'conectado' || pendiente || envio !== null;

  const alcanzables = useMemo(
    () => (mio ? conquistables(opciones) : new Set<TerritorioId>()),
    [mio, opciones],
  );
  const orden = useMemo(() => {
    if (!elegido) return null;
    const planes = opciones.has(elegido) ? [] : planesContra(opciones, elegido);
    return ordenDe(turno, opciones, planes);
    // De todo el turno, solo importa lo que se ha tocado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mio, elegido, desde, turno.paso, opciones]);
  const maximo = orden && 'maximo' in orden ? orden.maximo : 0;
  const minimo = orden?.tipo === 'atacar' ? orden.plan.coste : 1;
  // Se propone lo que cuesta conquistar o, si no se ataca, todo lo que se puede.
  const propuesta = orden?.tipo === 'atacar' ? minimo : maximo;
  const cantidad = Math.min(maximo, Math.max(minimo, turno.cantidad ?? propuesta));
  const tropasNuevas = mio ? (jugadorDe(vista, vista.yo)?.tropasNuevas ?? 0) : 0;
  const poniendo = turno.poniendo && tropasNuevas > 0;

  // ---------- Envíos ----------

  const ultimaOrden = useRef(0);
  const lanzar = (accion: Accion, luego: Accion | null = null) => {
    const { cumplidas } = cliente.estado();
    ultimaOrden.current = Date.now();
    if (cliente.accion(accion))
      cambiar({ envio: { accion, numero, cumplidas, luego }, nota: null, dudando: false });
    else cambiar({ envio: null, nota: notaDeFallo(accion, luego) });
  };

  useLayoutEffect(() => {
    if (!envio || pendiente) return;
    const { accion, luego } = envio;
    if (estado.cumplidas === envio.cumplidas)
      return cambiar({ envio: null, nota: notaDeFallo(accion, luego) });
    if (luego) return lanzar(luego);
    // La rueda tapa los vecinos: cumplida la orden, deja ver el mapa.
    cambiar({ ...NADA, envio: null });
    // Solo cuenta la respuesta a lo enviado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envio, pendiente, estado.cumplidas]);

  const dobleClic = () => Date.now() - ultimaOrden.current < PAUSA_ORDEN_MS;

  // ---------- Toques en el mapa ----------

  const soltar = () => cambiar(NADA);
  const elegir = (id: TerritorioId) => {
    if (envio || dobleClic()) return;
    // Volver a tocar un territorio cierra su rueda.
    if (id === elegido && orden?.tipo !== 'mover') return soltar();
    if (orden?.tipo === 'mover' && orden.destinos.includes(id))
      return cambiar({ elegido: id, cantidad: null, nota: null, motivo: null });
    if (poniendo && opciones.has(id)) return cambiar({ ...NADA, elegido: id, paso: 'reforzar' });
    // Tocar antes un territorio propio y después a quién ataca también vale.
    const origen = !opciones.has(id) && elegido && opciones.has(elegido) ? elegido : null;
    cambiar({ ...NADA, elegido: id, desde: origen });
  };

  return {
    mio,
    orden,
    elegido,
    opciones,
    /** Lo que se puede conquistar ahora mismo. */
    alcanzables,
    /** Tropas recibidas en este turno que aún no están en ningún territorio. */
    tropasNuevas,
    nota: turno.nota,
    motivo: turno.motivo,
    dudando: turno.dudando,
    poniendo,
    cantidad,
    minimo,
    maximo,
    ocupado,
    elegir,
    soltar,
    alCantidad: (n: number) => cambiar({ cantidad: n }),
    /** Dice por qué no se puede hacer algo de la rueda. */
    explicar: (motivo: string) => cambiar({ motivo }),
    /** Enseña dónde se pueden poner las tropas nuevas, o deja de enseñarlo. */
    ponerTropas: () => !envio && cambiar({ ...NADA, poniendo: !poniendo }),
    /** Elige qué hacer con un territorio propio. */
    empezar: (paso: Exclude<Paso, 'enviar'>, territorio: TerritorioId) =>
      cambiar({ ...NADA, paso, elegido: territorio, desde: paso === 'mover' ? territorio : null }),
    /** Deja enviar a un ataque más tropas de las que cuesta. */
    contar: () => cambiar({ paso: 'enviar', cantidad: null, motivo: null }),
    /** Cambia el territorio desde el que se ataca. */
    atacarDesde: (origen: TerritorioId) => cambiar({ desde: origen, cantidad: null, motivo: null }),
    reforzar: (territorio: TerritorioId) =>
      lanzar({ tipo: 'reforzar', territorio, tropas: cantidad }),
    /** Conquista, reforzando antes el origen con las tropas que falten. */
    conquistar: ({ origen, destino, libres }: Plan) => {
      const ataque = { tipo: 'atacar', origen, destino, tropas: cantidad } as const;
      if (cantidad <= libres) lanzar(ataque);
      else lanzar({ tipo: 'reforzar', territorio: origen, tropas: cantidad - libres }, ataque);
    },
    mover: (origen: TerritorioId, destino: TerritorioId) =>
      lanzar({ tipo: 'mover', origen, destino, tropas: cantidad }),
    terminar: () => {
      if (dobleClic()) return;
      if (!turno.dudando && tropasNuevas > 0) cambiar({ ...NADA, dudando: true });
      else lanzar({ tipo: 'terminarTurno' });
    },
    /** Deshace lo último que se eligió. Devuelve false si no había nada. */
    retroceder: (): boolean => {
      if (!elegido && !turno.dudando && !poniendo) return false;
      if (envio) return true;
      if (orden?.tipo === 'atacar' && orden.contando) cambiar({ paso: null, cantidad: null });
      else if (orden?.tipo === 'mover' && orden.destino) cambiar({ elegido: orden.origen, cantidad: null });
      else if (turno.paso && orden?.tipo !== 'propio')
        cambiar({ ...NADA, elegido: turno.desde ?? elegido });
      else soltar();
      return true;
    },
  };
}

function notaDeFallo(accion: Accion, luego: Accion | null): string | null {
  if (accion.tipo !== 'reforzar') return null;
  const inicio = `No se ha podido reforzar ${MAPA[accion.territorio].nombre} con ${tropas(accion.tropas)}`;
  return luego ? `${inicio}, así que no se ha atacado.` : `${inicio}.`;
}

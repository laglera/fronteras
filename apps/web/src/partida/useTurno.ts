import { MAPA, type Accion, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useConsultas } from '../motor/consultas';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { jugadorDe } from '../jugadores';
import { tropas } from '../textos';
import { conquistables, opcionesPropias, planesContra, type Opciones, type Plan } from './ordenes';

/** Tras dar una orden, el segundo toque de un doble clic caería en el mapa o en «Terminar turno». */
const PAUSA_ORDEN_MS = 500;

/** Acción que se espera del servidor. */
interface Envio {
  accion: Accion;
  /** Turno en el que se dio. */
  numero: number;
  /** Acciones cumplidas antes de enviarla. */
  cumplidas: number;
  /** El ataque para el que se colocan tropas. */
  luego: Accion | null;
}

interface EstadoTurno {
  numero: number;
  mio: boolean;
  elegido: TerritorioId | null;
  /** De dónde sale el ataque, si se ha elegido, o las tropas que se mueven. */
  desde: TerritorioId | null;
  moviendo: boolean;
  /** null: la cantidad propuesta. */
  cantidad: number | null;
  nota: string | null;
  /** Se ha pedido terminar el turno con tropas sin colocar. */
  dudando: boolean;
  envio: Envio | null;
}

const NADA = {
  elegido: null,
  desde: null,
  moviendo: false,
  cantidad: null,
  nota: null,
  dudando: false,
} as const;

/** Lo que se está preparando, según lo que se ha tocado en el mapa. */
export type Orden =
  | { tipo: 'propio'; id: TerritorioId; maximo: number }
  | { tipo: 'atacar'; id: TerritorioId; plan: Plan; planes: readonly Plan[]; maximo: number }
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
  { elegido, desde, moviendo }: EstadoTurno,
  opciones: Opciones,
  planes: readonly Plan[],
): Orden | null {
  if (!elegido) return null;
  const origen = moviendo && desde ? opciones.get(desde) : undefined;
  if (desde && origen && !origen.mover.motivo) {
    const { destinos, maximo } = origen.mover;
    const destino = destinos.includes(elegido) ? elegido : null;
    return { tipo: 'mover', origen: desde, destino, destinos, maximo };
  }
  const propias = opciones.get(elegido);
  if (propias) return { tipo: 'propio', id: elegido, maximo: propias.colocar.maximo };
  const plan = planes.find((p) => p.origen === desde) ?? planes[0];
  return plan
    ? { tipo: 'atacar', id: elegido, plan, planes, maximo: plan.maximo }
    : { tipo: 'ajeno', id: elegido };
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
    if (!mio || !elegido) return null;
    const planes = opciones.has(elegido) ? [] : planesContra(opciones, elegido);
    return ordenDe(turno, opciones, planes);
    // De todo el turno, solo importa lo que se ha tocado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mio, elegido, desde, turno.moviendo, opciones]);
  const maximo = orden && 'maximo' in orden ? orden.maximo : 0;
  const minimo = orden?.tipo === 'atacar' ? orden.plan.coste : 1;
  // Se propone lo que cuesta conquistar o, si no se ataca, todo lo que se puede.
  const propuesta = orden?.tipo === 'atacar' ? minimo : maximo;
  const cantidad = Math.min(maximo, Math.max(minimo, turno.cantidad ?? propuesta));
  const porColocar = mio ? (jugadorDe(vista, vista.yo)?.porColocar ?? 0) : 0;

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
    const actua = accion.tipo === 'atacar' || accion.tipo === 'mover';
    cambiar(actua ? { ...NADA, envio: null } : { envio: null, cantidad: null });
    // Solo cuenta la respuesta a lo enviado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envio, pendiente, estado.cumplidas]);

  const dobleClic = () => Date.now() - ultimaOrden.current < PAUSA_ORDEN_MS;

  // ---------- Toques en el mapa ----------

  const elegir = (id: TerritorioId) => {
    if (!mio) return cambiar({ elegido: elegido === id ? null : id });
    if (envio || dobleClic()) return;
    if (orden?.tipo === 'mover' && orden.destinos.includes(id))
      return cambiar({ elegido: id, cantidad: null, nota: null });
    // Tocar antes un territorio propio y después a quién ataca también vale.
    const origen = !opciones.has(id) && elegido && opciones.has(elegido) ? elegido : null;
    cambiar({ ...NADA, elegido: id, desde: origen });
  };
  const soltar = () => cambiar(NADA);

  return {
    mio,
    orden,
    elegido,
    opciones,
    /** Lo que se puede conquistar ahora mismo. */
    alcanzables,
    /** Tropas recibidas en este turno que aún no están en ningún territorio. */
    porColocar,
    nota: turno.nota,
    dudando: turno.dudando,
    cantidad,
    maximo,
    ocupado,
    elegir,
    soltar,
    alCantidad: (n: number) => cambiar({ cantidad: n }),
    /** Cambia el territorio desde el que se ataca. */
    atacarDesde: (origen: TerritorioId) => cambiar({ desde: origen, cantidad: null }),
    colocar: (territorio: TerritorioId) =>
      lanzar({ tipo: 'colocar', territorio, tropas: cantidad }),
    /** Conquista, colocando antes en el origen las tropas que falten. */
    conquistar: ({ origen, destino, libres }: Plan) => {
      const ataque = { tipo: 'atacar', origen, destino, tropas: cantidad } as const;
      if (cantidad <= libres) lanzar(ataque);
      else lanzar({ tipo: 'colocar', territorio: origen, tropas: cantidad - libres }, ataque);
    },
    /** Pasa a elegir en el mapa adónde van las tropas de un territorio. */
    empezarAMover: (origen: TerritorioId) =>
      cambiar({ ...NADA, elegido: origen, desde: origen, moviendo: true }),
    mover: (origen: TerritorioId, destino: TerritorioId) =>
      lanzar({ tipo: 'mover', origen, destino, tropas: cantidad }),
    terminar: () => {
      if (dobleClic()) return;
      if (!turno.dudando && porColocar > 0) cambiar({ ...NADA, dudando: true });
      else lanzar({ tipo: 'terminarTurno' });
    },
    /** Deshace lo último que se eligió. Devuelve false si no había nada. */
    retroceder: (): boolean => {
      if (!elegido && !turno.dudando) return false;
      if (envio) return true;
      if (orden?.tipo === 'mover')
        cambiar(
          orden.destino
            ? { elegido: orden.origen, cantidad: null }
            : { ...NADA, elegido: orden.origen },
        );
      else soltar();
      return true;
    },
  };
}

function notaDeFallo(accion: Accion, luego: Accion | null): string | null {
  if (accion.tipo !== 'colocar') return null;
  const inicio = `No se han podido colocar ${tropas(accion.tropas)} en ${MAPA[accion.territorio].nombre}`;
  return luego ? `${inicio}, así que no se ha atacado.` : `${inicio}.`;
}

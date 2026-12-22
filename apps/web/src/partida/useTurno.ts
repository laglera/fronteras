import {
  BALANCE,
  MAPA,
  type Accion,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { useLayoutEffect, useMemo, useState } from 'react';
import { jugadorDe } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { tropas } from '../textos';
import { ajustar, costeDe, cupo, marcadas, poner, type Borrador } from './borrador';
import {
  avanzarA,
  destinosDe,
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

/** Acción que se espera del servidor y lo que se hará después si la acepta. */
interface Envio {
  accion: Accion;
  /** Acciones cumplidas antes de enviarla. */
  cumplidas: number;
  luego: 'atacar' | 'terminar' | null;
}

interface EstadoTurno {
  numero: number;
  paso: Paso;
  foco: Foco;
  /** null: la cantidad propuesta. */
  cantidad: number | null;
  borrador: Borrador;
  /** Aviso breve del paso: por qué se ha saltado otro o qué orden no se ha hecho. */
  nota: string | null;
  envio: Envio | null;
}

function empezar(vista: VistaPartida, opciones: Opciones): EstadoTurno {
  const { paso, saltado } = avanzarA(vista, opciones, 'reclutar');
  return {
    numero: vista.turno.numero,
    paso,
    foco: SIN_FOCO,
    cantidad: null,
    borrador: new Map(),
    nota: saltado,
    envio: null,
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
  const mio = vista.turno.jugadorId === vista.yo;
  const opciones = useMemo(() => opcionesPropias(consultas, vista), [consultas, vista]);

  const [guardado, setTurno] = useState(() => empezar(vista, opciones));
  let turno = guardado;
  if (turno.numero !== vista.turno.numero) {
    // Quien mira un territorio en el turno de otro no lo pierde porque pase al siguiente.
    const { mirado } = turno.foco;
    turno = empezar(vista, opciones);
    if (!mio) turno.foco = { ...SIN_FOCO, mirado };
    setTurno(turno);
  }
  const cambiar = (cambios: Partial<EstadoTurno>) => setTurno((t) => ({ ...t, ...cambios }));

  const { paso, envio, nota } = turno;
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

  const lanzar = (accion: Accion, luego: Envio['luego'] = null) => {
    const { cumplidas } = cliente.estado();
    if (cliente.accion(accion)) cambiar({ envio: { accion, cumplidas, luego } });
    else cambiar({ envio: null, nota: notaDeFallo(accion, borrador) });
  };
  const ir = (nuevo: Paso) => {
    const { paso: siguiente, saltado } = avanzarA(vista, opciones, nuevo);
    cambiar({ paso: siguiente, nota: saltado, foco: SIN_FOCO, cantidad: null, envio: null });
  };
  /** Envía el borrador, de territorio en territorio, y después hace `luego`. */
  const vaciar = (pendientes: Borrador, luego: 'atacar' | 'terminar') => {
    const [primero] = pendientes;
    if (primero) lanzar({ tipo: 'reclutar', territorio: primero[0], tropas: primero[1] }, luego);
    else if (luego === 'terminar') lanzar({ tipo: 'terminarTurno' });
    else ir(luego);
  };

  useLayoutEffect(() => {
    if (!envio || pendiente) return;
    const { accion, luego } = envio;
    if (estado.cumplidas === envio.cumplidas) {
      cambiar({ envio: null, nota: notaDeFallo(accion, borrador) });
      return;
    }
    if (accion.tipo === 'reclutar') {
      const resto = ajustar(poner(turno.borrador, accion.territorio, 0), opciones, oro);
      cambiar({ borrador: resto, envio: null });
      if (luego) vaciar(resto, luego);
      return;
    }
    const movio = accion.tipo === 'atacar' || accion.tipo === 'mover';
    cambiar({ envio: null, ...(movio && { foco: SIN_FOCO, cantidad: null }) });
    // Solo cuenta la respuesta a lo enviado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envio, pendiente, estado.cumplidas]);

  // ---------- Toques en el mapa ----------

  const enfocar = (nuevo: Partial<Foco>) =>
    cambiar({ foco: { ...SIN_FOCO, ...nuevo }, cantidad: null, nota: null });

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
    fortificar: (territorio: TerritorioId) => lanzar({ tipo: 'fortificar', territorio }),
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

function notaDeFallo(accion: Accion, borrador: Borrador): string | null {
  if (accion.tipo !== 'reclutar') return null;
  const inicio = `No se ha podido reclutar ${tropas(accion.tropas)} en ${MAPA[accion.territorio].nombre}.`;
  const resto = marcadas(poner(borrador, accion.territorio, 0));
  return resto ? `${inicio} Sigue marcado lo demás.` : inicio;
}

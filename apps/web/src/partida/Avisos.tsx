import { BALANCE, type VistaPartida } from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import type { ClientePartida, EntradaCronica, EstadoCliente } from '../red/tipos';
import { textoEvento } from '../textos';
import { IconoCerrar, IconoTraicion } from './Iconos';

const FALLOS_PARA_AYUDAR = 3;

export function SinConexion({ estado }: { estado: EstadoCliente }) {
  if (estado.conexion !== 'reconectando') return null;
  return (
    <p
      role="status"
      className="pointer-events-auto rounded-[6px] bg-brasa px-4 py-2.5 text-center font-bold text-noche"
    >
      Sin conexión. Volviendo a entrar…{' '}
      {estado.fallos >= FALLOS_PARA_AYUDAR
        ? 'Está tardando: comprueba tu red.'
        : 'Hasta entonces no se envía ninguna orden.'}
    </p>
  );
}

/** Tras dos turnos agotados juega un bot, aunque la pestaña siga abierta. */
export function Ausencia({ estado, cliente }: { estado: EstadoCliente; cliente: ClientePartida }) {
  const yo = estado.sala?.participantes.find((p) => p.id === estado.jugadorId);
  return (
    <div role="status">
      {yo?.sustituidoPorBot && (
        <div className="surgir pointer-events-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[8px] bg-white p-4 text-noche">
          <p className="min-w-0 flex-1 basis-60">
            <b className="block text-[21px] leading-6">Un bot está jugando por ti</b>
            Se te acabó el tiempo en dos turnos seguidos.
          </p>
          <button
            type="button"
            className="boton boton-fuego min-h-12 text-lg estrecha:w-full"
            disabled={estado.conexion !== 'conectado' || estado.pendiente.sala}
            onClick={() => cliente.volver()}
          >
            Volver a jugar
          </button>
        </div>
      )}
    </div>
  );
}

const DURACION_MS = 9_000;

/** Errores del servidor. Se cierran solos. */
export function Aviso({ estado, cliente }: { estado: EstadoCliente; cliente: ClientePartida }) {
  const { aviso } = estado;
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => cliente.descartarAviso(), DURACION_MS);
    return () => clearTimeout(t);
  }, [aviso, cliente]);

  return (
    <div role="alert">
      {aviso && (
        <div
          key={aviso.id}
          className="surgir pointer-events-auto flex items-center gap-3 rounded-[6px] bg-white py-1.5 pr-1.5 pl-4 text-noche"
        >
          <p className="flex-1 leading-snug">{aviso.mensaje}</p>
          <button
            type="button"
            className="boton boton-claro size-11 shrink-0 px-0"
            aria-label="Cerrar el aviso"
            onClick={() => cliente.descartarAviso()}
          >
            <IconoCerrar />
          </button>
        </div>
      )}
    </div>
  );
}

/** Cuánto se ve entero el aviso de una traición antes de recogerse. */
const TRAICION_MS = 4_000;
/** El toque que lo recoge tiene que haber llegado antes a lo que se quería tocar. */
const PAUSA_TOQUE_MS = 100;

export type Traicion = ReturnType<typeof useTraicion>;

/**
 * La última traición ajena. Se anuncia sobre el mapa, y no solo en la crónica, y se recoge sola o al
 * tocar el mapa. Si se vuelve a abrir, espera a que se toque algo.
 */
export function useTraicion(cronica: readonly EntradaCronica[], vista: VistaPartida) {
  const [cerrada, setCerrada] = useState(() => cronica.at(-1)?.id ?? 0);
  const [recogida, setRecogida] = useState(0);
  /** La que alguien ha abierto o está usando con el teclado: esa no se recoge por tiempo. */
  const [retenida, setRetenida] = useState(0);
  const entrada = cronica.findLast(
    ({ id, evento }) =>
      id > cerrada && evento.tipo === 'pactoTraicionado' && evento.por !== vista.yo,
  );
  const id = entrada?.id ?? 0;
  const abierta = id !== recogida;

  useEffect(() => {
    if (!abierta || retenida === id) return;
    const espera = setTimeout(() => setRecogida(id), TRAICION_MS);
    return () => clearTimeout(espera);
  }, [abierta, retenida, id]);
  useEffect(() => {
    if (!abierta) return;
    let espera: ReturnType<typeof setTimeout>;
    const alSoltar = (e: PointerEvent) => {
      if (!(e.target instanceof Element && e.target.closest('.mapamundi'))) return;
      clearTimeout(espera);
      espera = setTimeout(() => setRecogida(id), PAUSA_TOQUE_MS);
    };
    window.addEventListener('pointerup', alSoltar);
    return () => {
      clearTimeout(espera);
      window.removeEventListener('pointerup', alSoltar);
    };
  }, [abierta, id]);

  return {
    entrada,
    abierta,
    retenida: retenida === id,
    retener: () => setRetenida(id),
    abrir: () => {
      setRetenida(id);
      setRecogida(0);
    },
    cerrar: () => setCerrada(id),
  };
}

export function AvisoTraicion({ traicion, vista }: { traicion: Traicion; vista: VistaPartida }) {
  const { entrada, abierta } = traicion;
  return (
    <div aria-live="polite">
      {entrada && abierta && (
        <div
          key={entrada.id}
          className="surgir pointer-events-auto flex items-center gap-3 rounded-[8px] bg-white py-2 pr-2 pl-4 text-noche"
        >
          <p className="flex-1 leading-snug">
            <b className="block text-lg leading-6">{textoEvento(entrada.evento, vista)}</b>
            No podrá aliarse con nadie durante {BALANCE.pactos.rondasSinPactosPorTraicion} rondas.
          </p>
          <CerrarTraicion traicion={traicion} />
        </div>
      )}
    </div>
  );
}

function CerrarTraicion({ traicion }: { traicion: Traicion }) {
  const boton = useRef<HTMLButtonElement>(null);
  // Al volver a abrir el aviso desaparece el botón pulsado: el foco pasa a este.
  const alAparecer = useRef(traicion.retenida);
  useEffect(() => {
    if (alAparecer.current) boton.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button
      ref={boton}
      type="button"
      className="boton boton-claro size-11 shrink-0 px-0"
      aria-label="Cerrar el aviso de traición"
      onFocus={traicion.retener}
      onClick={traicion.cerrar}
    >
      <IconoCerrar />
    </button>
  );
}

/** El aviso recogido, con los botones del pie del mapa: ahí no se encuadra ningún territorio. */
export function TraicionRecogida({ traicion }: { traicion: Traicion }) {
  if (!traicion.entrada || traicion.abierta) return null;
  return (
    <button
      type="button"
      className="boton boton-claro surgir pointer-events-auto mb-3 shrink-0 px-3 estrecha:w-11 estrecha:px-0"
      aria-label="Ver el aviso de traición"
      onClick={traicion.abrir}
    >
      <span className="estrecha:hidden">¡Traición!</span>
      {/* En un móvil no cabe el texto en la fila de botones. */}
      <span className="ancha:hidden">
        <IconoTraicion />
      </span>
    </button>
  );
}

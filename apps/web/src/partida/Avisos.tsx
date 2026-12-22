import { BALANCE, type VistaPartida } from '@fronteras/shared';
import { useEffect, useState } from 'react';
import type { ClientePartida, EntradaCronica, EstadoCliente } from '../red/tipos';
import { textoEvento } from '../textos';
import { IconoCerrar } from './Iconos';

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

/** Una traición ajena se anuncia sobre el mapa, y no solo en la crónica, hasta que se cierra. */
export function AvisoTraicion(p: { cronica: readonly EntradaCronica[]; vista: VistaPartida }) {
  const { cronica, vista } = p;
  const [cerrada, setCerrada] = useState(() => cronica.at(-1)?.id ?? 0);
  const ultima = cronica.findLast(
    ({ id, evento }) =>
      id > cerrada && evento.tipo === 'pactoTraicionado' && evento.por !== vista.yo,
  );
  return (
    <div aria-live="polite">
      {ultima && (
        <div
          key={ultima.id}
          className="surgir pointer-events-auto flex items-center gap-3 rounded-[8px] bg-white py-2 pr-2 pl-4 text-noche"
        >
          <p className="flex-1 leading-snug">
            <b className="block text-lg leading-6">{textoEvento(ultima.evento, vista)}</b>
            Pierde {BALANCE.pactos.lealtadPerdidaPorTraicion} de lealtad en todos sus territorios.
          </p>
          <button
            type="button"
            className="boton boton-claro size-11 shrink-0 px-0"
            aria-label="Cerrar el aviso de traición"
            onClick={() => setCerrada(ultima.id)}
          >
            <IconoCerrar />
          </button>
        </div>
      )}
    </div>
  );
}

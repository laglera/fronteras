import { useEffect } from 'react';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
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

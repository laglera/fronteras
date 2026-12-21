import { useEffect } from 'react';
import type { ClientePartida, EstadoCliente } from '../red/tipos';

const FALLOS_PARA_AYUDAR = 3;

export function SinConexion({ estado }: { estado: EstadoCliente }) {
  if (estado.conexion !== 'reconectando') return null;
  return (
    <p role="status" className="bg-magenta px-3 py-2 text-center font-bold text-papel">
      Sin conexión. Volviendo a entrar…{' '}
      {estado.fallos >= FALLOS_PARA_AYUDAR
        ? 'Está tardando: comprueba tu red y que el código sea correcto.'
        : 'Hasta entonces no se envía ninguna orden.'}
    </p>
  );
}

const DURACION_MS = 9_000;

export function Aviso({ estado, cliente }: { estado: EstadoCliente; cliente: ClientePartida }) {
  const { aviso } = estado;
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => cliente.descartarAviso(), DURACION_MS);
    return () => clearTimeout(t);
  }, [aviso, cliente]);

  return (
    <div role="alert" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 p-3">
      {aviso && (
        <div
          key={aviso.id}
          className="surgir sobre-tinta pointer-events-auto mx-auto flex max-w-xl items-center gap-3 border border-papel bg-tinta p-3 text-papel"
        >
          <p className="flex-1 leading-snug">{aviso.mensaje}</p>
          <button type="button" className="boton px-3" onClick={() => cliente.descartarAviso()}>
            Cerrar
          </button>
        </div>
      )}
    </div>
  );
}

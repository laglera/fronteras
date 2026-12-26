import { useSyncExternalStore, type ReactNode } from 'react';
import { Aviso, SinConexion } from '../partida/Avisos';
import { SonidoPartida } from '../sonido/SonidoPartida';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { navegar } from '../ruta';
import { Final } from './Final';
import { Lamina, Titulo } from './Lamina';
import { Partida } from './Partida';
import { Sala } from './Sala';

interface Props {
  cliente: ClientePartida;
  /** Qué enseñar cuando el servidor no deja entrar. */
  alRechazar?: (estado: EstadoCliente) => ReactNode;
}

/** Elige la pantalla según el momento de la partida. */
export function Mesa(props: Props) {
  const estado = useSyncExternalStore(props.cliente.suscribir, props.cliente.estado);
  // Fuera de las pantallas, para que el final se oiga al pasar de una a otra.
  return (
    <>
      <SonidoPartida estado={estado} />
      <Pantalla {...props} estado={estado} />
    </>
  );
}

function Pantalla({ cliente, alRechazar, estado }: Props & { estado: EstadoCliente }) {
  const { vista, sala, partida } = estado;
  // Quien se queda fuera de la revancha puede seguir mirando cómo acabó la partida.
  if (estado.rechazo && alRechazar && !vista?.resultado) return alRechazar(estado);

  // La clave hace que la revancha empiece de cero, aunque no se haya pasado por el final.
  if (vista && !(vista.fase === 'terminada' && vista.resultado))
    return <Partida key={partida} cliente={cliente} estado={estado} vista={vista} />;
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto grid max-w-140 gap-2 p-3">
        <SinConexion estado={estado} />
        <Aviso estado={estado} cliente={cliente} />
      </div>
      {vista?.resultado ? (
        <Final key={partida} cliente={cliente} estado={estado} vista={vista} resultado={vista.resultado} />
      ) : sala ? (
        <Sala cliente={cliente} estado={estado} sala={sala} />
      ) : (
        <Lamina>
          <Titulo>Entrando en la partida…</Titulo>
          <button
            type="button"
            className="boton boton-acero mt-8 h-13 text-lg"
            onClick={() => navegar('/')}
          >
            Volver al inicio
          </button>
        </Lamina>
      )}
    </>
  );
}

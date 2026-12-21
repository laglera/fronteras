import { useSyncExternalStore, type ReactNode } from 'react';
import { Aviso, SinConexion } from '../partida/Avisos';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { navegar } from '../ruta';
import { Final } from './Final';
import { Lamina } from './Lamina';
import { Partida } from './Partida';
import { Sala } from './Sala';

interface Props {
  cliente: ClientePartida;
  /** Qué enseñar cuando el servidor no deja entrar. */
  alRechazar?: (estado: EstadoCliente) => ReactNode;
}

/** Elige la pantalla según el momento de la partida. */
export function Mesa({ cliente, alRechazar }: Props) {
  const estado = useSyncExternalStore(cliente.suscribir, cliente.estado);
  if (estado.rechazo && alRechazar) return alRechazar(estado);

  const { vista, sala } = estado;
  return (
    <>
      <SinConexion estado={estado} />
      {vista?.fase === 'terminada' && vista.resultado ? (
        <Final vista={vista} resultado={vista.resultado} />
      ) : vista ? (
        <Partida cliente={cliente} estado={estado} vista={vista} />
      ) : sala ? (
        <Sala cliente={cliente} estado={estado} sala={sala} />
      ) : (
        <Lamina>
          <h1 className="text-2xl font-black">Entrando en la partida…</h1>
          <button type="button" className="boton mt-6" onClick={() => navegar('/')}>
            Volver al inicio
          </button>
        </Lamina>
      )}
      <Aviso estado={estado} cliente={cliente} />
    </>
  );
}

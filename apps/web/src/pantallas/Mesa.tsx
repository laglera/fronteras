import { useSyncExternalStore, type ReactNode } from 'react';
import { Aviso, SinConexion } from '../partida/Avisos';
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
          <Titulo>Entrando en la partida…</Titulo>
          <button type="button" className="boton boton-acero mt-8 h-13 text-lg" onClick={() => navegar('/')}>
            Volver al inicio
          </button>
        </Lamina>
      )}
      <Aviso estado={estado} cliente={cliente} />
    </>
  );
}

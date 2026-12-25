import {
  BALANCE,
  CONTINENTES,
  MAPA,
  tropasQueDa,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, nombreCorto, Simbolo } from '../jugadores';
import { tropas } from '../textos';

interface Props {
  vista: VistaPartida;
  id: TerritorioId;
  /** Qué pasará, o qué conviene saber de él. */
  children?: ReactNode;
}

/** De quién es un territorio, cuánto tiene y qué da. */
export function Ficha({ vista, id, children }: Props) {
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const continente = MAPA[id].continente;
  return (
    <>
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5">
        {dueno && <Simbolo asiento={dueno.asiento} tamano={17} />}
        <span className="max-w-40 truncate">
          {dueno && (dueno.id === vista.yo ? 'Tuyo' : nombreCorto(dueno))}
        </span>
        {dueno?.esBot && <EtiquetaBot />}
        <span className="whitespace-nowrap">· {tropas(t.tropas)} ·</span>
        <b className="whitespace-nowrap text-white">Da +{tropasQueDa(id)} por turno</b>
        <span className="whitespace-nowrap">
          · Con {CONTINENTES[continente].nombre} entera, +{BALANCE.continentes[continente]} más
        </span>
      </p>
      {children && <p className="mt-0.5 text-white">{children}</p>}
    </>
  );
}

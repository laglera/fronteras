import {
  BALANCE,
  CONTINENTES,
  MAPA,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, nombreCorto, Simbolo } from '../jugadores';
import { NOMBRE_TERRENO, plural, tropas } from '../textos';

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
          {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : nombreCorto(dueno)}
        </span>
        {dueno?.esBot && <EtiquetaBot />}
        <span className="whitespace-nowrap">· {tropas(t.tropas)} ·</span>
        <span className="whitespace-nowrap">terreno {NOMBRE_TERRENO[MAPA[id].terreno]}, {plural(MAPA[id].terreno, 'punto', 'puntos')} ·</span>
        <span className="whitespace-nowrap">
          {CONTINENTES[continente].nombre} (+{BALANCE.continentes[continente]})
        </span>
      </p>
      {children && <p className="mt-0.5 text-white">{children}</p>}
    </>
  );
}

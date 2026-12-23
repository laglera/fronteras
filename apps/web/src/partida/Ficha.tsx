import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_DE,
  MAPA,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, nombreCorto, Simbolo } from '../jugadores';
import { FRONTERAS_CERRADAS } from '../mapa/datos';
import { enumerar, NOMBRE_TERRENO, plural, tropas } from '../textos';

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
  const continente = CONTINENTE_DE[id];
  const cerradas = FRONTERAS_CERRADAS.filter(({ entre }) => entre.includes(id)).map(
    ({ entre: [a, b] }) => MAPA[a === id ? b : a].nombre,
  );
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
      {(children || cerradas.length > 0) && (
        <p className="mt-0.5">
          <span className="text-white">{children}</span>
          {cerradas.length > 0 && ` Frontera cerrada con ${enumerar(cerradas)}.`}
        </p>
      )}
    </>
  );
}

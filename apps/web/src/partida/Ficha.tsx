import { MAPA, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, nombreCorto, Simbolo } from '../jugadores';
import { tropas } from '../textos';

/** De quién es un territorio y cuánto tiene, en el turno de otra persona. */
export function Ficha({ vista, id }: { vista: VistaPartida; id: TerritorioId }) {
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  return (
    <p className="flex min-w-0 items-center gap-x-1.5">
      {dueno && <Simbolo asiento={dueno.asiento} tamano={17} />}
      <span className="max-w-40 truncate">
        {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : nombreCorto(dueno)}
      </span>
      {dueno?.esBot && <EtiquetaBot />}
      <span className="whitespace-nowrap">
        · {tropas(t.tropas)} · {MAPA[id].poblacion} de población
      </span>
    </p>
  );
}

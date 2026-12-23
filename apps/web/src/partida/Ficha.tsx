import type { TerritorioId, VistaPartida } from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { tropas } from '../textos';
import { problemaDe } from './problemas';

/** Lo que conviene saber de un territorio a primera vista, en el turno de otra persona. */
export function Ficha({ vista, id }: { vista: VistaPartida; id: TerritorioId }) {
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const problema = problemaDe(vista, id);
  return (
    <>
      <p className="flex min-w-0 items-center gap-x-1.5">
        {dueno && <Simbolo asiento={dueno.asiento} tamano={17} />}
        <span className="max-w-40 truncate">
          {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : dueno.apodo}
        </span>
        {dueno?.esBot && <EtiquetaBot />}
        <span className="whitespace-nowrap">
          · {tropas(t.tropas)} · {t.poblacion} de población
        </span>
      </p>
      {/* Una sola línea: el resto está en «Más detalles». */}
      {problema && <b className="block text-ocaso">{problema}.</b>}
    </>
  );
}

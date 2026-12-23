import type { VistaPartida } from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import type { EntradaCronica } from '../red/tipos';
import { autorDe, textoEvento } from '../textos';

/** Lo último que ha pasado, de más reciente a más antiguo. */
export function Cronica({
  entradas,
  vista,
}: {
  entradas: readonly EntradaCronica[];
  vista: VistaPartida;
}) {
  const lineas = entradas.flatMap(({ id, evento }) => {
    const texto = textoEvento(evento, vista);
    return texto ? [{ id, evento, texto }] : [];
  });
  if (lineas.length === 0) return <p className="text-niebla">Todavía no ha pasado nada.</p>;
  return (
    <ol>
      {lineas.toReversed().map(({ id, evento, texto }) => {
        const jugador = jugadorDe(vista, autorDe(evento));
        const turno = evento.tipo === 'turnoIniciado';
        const grave =
          evento.tipo === 'pactoTraicionado' ||
          (evento.tipo === 'conquista' && evento.defensor === vista.yo);
        return (
          <li
            key={id}
            className={`flex gap-2.5 py-1.5 leading-snug ${turno ? 'mb-2 border-b border-noche-3 pt-3 pb-2.5 font-bold' : ''} ${grave ? 'font-bold text-ocaso' : ''}`}
          >
            <span className="mt-px w-4.5 shrink-0">
              {jugador && <Simbolo asiento={jugador.asiento} tamano={18} />}
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {evento.tipo === 'turnoIniciado' && `Ronda ${evento.ronda}. `}
              {texto} {turno && jugador?.esBot && <EtiquetaBot />}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

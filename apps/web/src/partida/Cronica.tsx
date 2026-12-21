import type { VistaPartida } from '@fronteras/shared';
import { jugadorDe, Simbolo } from '../jugadores';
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
  if (lineas.length === 0) return <p className="text-tinta-2">Todavía no ha pasado nada.</p>;
  return (
    <ol className="grid">
      {lineas.toReversed().map(({ id, evento, texto }) => {
        const autor = autorDe(evento);
        const jugador = autor && jugadorDe(vista, autor);
        const turno = evento.tipo === 'turnoIniciado';
        const grave = evento.tipo === 'pactoTraicionado' || evento.tipo === 'revuelta';
        return (
          <li
            key={id}
            className={`flex gap-2 py-1.5 leading-snug ${turno ? 'border-b border-tinta pt-3 font-bold' : ''} ${grave ? 'font-bold text-magenta-2' : ''}`}
          >
            <span className="mt-0.5 w-4 shrink-0">
              {jugador && <Simbolo asiento={jugador.asiento} tamano={16} />}
            </span>
            <span className="min-w-0">
              {evento.tipo === 'turnoIniciado' && `Ronda ${evento.ronda}. `}
              {texto}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

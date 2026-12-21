import { BALANCE, type VistaPartida } from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';

/** Cómo va cada jugador y qué hace falta para ganar. */
export function Marcador({ vista }: { vista: VistaPartida }) {
  const { territoriosParaGanar, rondas, puntosPorTerritorio, divisorPuntosPoblacion } =
    BALANCE.partida;
  const orden = [...vista.jugadores].sort((a, b) => b.puntos - a.puntos);
  return (
    <div className="grid gap-5">
      <table className="w-full text-lg">
        <caption className="sr-only">Marcador</caption>
        <thead>
          <tr className="text-right text-[15px] text-niebla">
            <th scope="col" className="pb-1.5 text-left font-normal">
              Jugador
            </th>
            <th scope="col" className="pb-1.5 pl-2 font-normal">
              Territorios
            </th>
            <th scope="col" className="pb-1.5 pl-2 font-normal">
              Tropas
            </th>
            <th scope="col" className="pb-1.5 pl-2 font-normal">
              Puntos
            </th>
          </tr>
        </thead>
        <tbody>
          {orden.map((j) => (
            <tr key={j.id} className="border-t border-noche-3 text-right">
              <th scope="row" className="py-2.5 text-left">
                <span className="flex items-center gap-2">
                  <Simbolo asiento={j.asiento} />
                  <span className={`[overflow-wrap:anywhere] ${j.eliminado ? 'line-through' : ''}`}>
                    {j.id === vista.yo ? 'Tú' : j.apodo}
                  </span>
                  {j.esBot && <EtiquetaBot />}
                </span>
              </th>
              <td>{j.numTerritorios}</td>
              <td>{j.numTropas}</td>
              <td className="font-bold">{j.puntos}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid gap-2 text-niebla">
        <p>
          <b className="text-white">Gana al instante</b> quien controle {territoriosParaGanar}{' '}
          territorios o se quede solo en el mapa.
        </p>
        <p>
          <b className="text-white">Al acabar la ronda {rondas}</b> gana quien tenga más puntos:{' '}
          {puntosPorTerritorio} por territorio y 1 por cada {divisorPuntosPoblacion} habitantes. Tú
          tienes {jugadorDe(vista, vista.yo)?.poblacionTotal ?? 0}.
        </p>
      </div>
    </div>
  );
}

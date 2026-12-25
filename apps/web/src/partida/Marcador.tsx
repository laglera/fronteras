import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_IDS,
  territoriosParaGanar,
  type VistaPartida,
} from '@fronteras/shared';
import { EtiquetaBot, Simbolo } from '../jugadores';
import { enumerar, sinAtaques } from '../textos';
import { duenoDe, situacionDe } from './continentes';
import { salidaDe } from './ganancia';

/** Cómo va cada jugador y qué hace falta para ganar. */
export function Marcador({ vista }: { vista: VistaPartida }) {
  const { rondas } = BALANCE.partida;
  const conSalida = vista.jugadores
    .map((j) => ({ ...j, ...salidaDe(j) }))
    .filter(({ total }) => total > 0);
  const orden = [...vista.jugadores].sort(
    (a, b) => b.numTerritorios - a.numTerritorios || b.numTropas - a.numTropas,
  );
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
              Gana por turno
            </th>
          </tr>
        </thead>
        <tbody>
          {orden.map((j) => (
            <tr key={j.id} className="border-t border-noche-3 text-right">
              <th scope="row" className="py-2.5 text-left">
                <span className="flex flex-wrap items-center gap-x-2">
                  <Simbolo asiento={j.asiento} />
                  <span className={`[overflow-wrap:anywhere] ${j.eliminado ? 'line-through' : ''}`}>
                    {j.id === vista.yo ? 'Tú' : j.apodo}
                  </span>
                  {j.esBot && <EtiquetaBot />}
                </span>
              </th>
              <td className="font-bold">{j.numTerritorios}</td>
              <td>{j.numTropas}</td>
              <td className="font-bold">+{j.tropasPorTurno}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {sinAtaques(vista) && conSalida.length > 0 && (
        <section>
          <h3 className="text-lg font-bold">De más en el primer turno</h3>
          <p className="text-[15px] text-niebla">
            Igualan la partida: jugar más tarde y algunas zonas son una desventaja.
          </p>
          <ul className="mt-1.5">
            {conSalida.map((j) => (
              <li key={j.id} className="flex items-center gap-2 border-t border-noche-3 py-1.5">
                <Simbolo asiento={j.asiento} />
                <span className="min-w-0 flex-1">
                  <b className="[overflow-wrap:anywhere]">{j.id === vista.yo ? 'Tú' : j.apodo}</b>
                  <span className="block text-[15px] text-niebla">
                    {enumerar(j.motivos.map((m) => `${m.tropas} ${m.motivo}`))}
                  </span>
                </span>
                <b className="text-xl">
                  {j.total}
                  <span className="sr-only"> tropas</span>
                </b>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="text-lg font-bold">Continentes</h3>
        <p className="text-[15px] text-niebla">
          Quien tenga uno entero gana esto de más por turno.
        </p>
        <ul className="mt-1.5">
          {CONTINENTE_IDS.map((id) => {
            const dueno = duenoDe(vista, id);
            return (
              <li key={id} className="flex items-center gap-2 border-t border-noche-3 py-1.5">
                <span className="min-w-0 flex-1">
                  <b>{CONTINENTES[id].nombre}</b>
                  <span className="flex items-center gap-1.5 text-[15px] text-niebla">
                    {dueno && <Simbolo asiento={dueno.asiento} tamano={14} />}
                    {situacionDe(vista, id)}
                  </span>
                </span>
                <b className="text-xl">
                  +{BALANCE.continentes[id]}
                  <span className="sr-only"> tropas por turno</span>
                </b>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="grid gap-2 text-niebla">
        <p>
          <b className="text-white">Gana al instante</b> quien controle{' '}
          {territoriosParaGanar(vista.jugadores.length)} territorios o se quede solo en el mapa.
        </p>
        <p>
          <b className="text-white">Al acabar la ronda {rondas}</b> gana quien tenga más territorios. Si
          hay empate, quien tenga más tropas.
        </p>
      </div>
    </div>
  );
}

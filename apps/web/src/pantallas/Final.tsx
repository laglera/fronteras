import type { Resultado, VistaPartida } from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { Mapamundi } from '../mapa/Mapamundi';
import { navegar } from '../ruta';
import { MOTIVO_FINAL } from '../textos';
import { Lamina, Titulo } from './Lamina';

export function Final({ vista, resultado }: { vista: VistaPartida; resultado: Resultado }) {
  const ganador = jugadorDe(vista, resultado.ganador);
  return (
    <Lamina mapa={<Mapamundi vista={vista} />}>
      <p className="mb-2 text-lg text-niebla">Fin de la partida</p>
      <Titulo>
        <span className="flex items-center gap-3 text-[52px] estrecha:text-[42px]">
          {ganador && <Simbolo asiento={ganador.asiento} tamano={46} />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {!ganador ? 'Empate' : ganador.id === vista.yo ? 'Has ganado' : `Gana ${ganador.apodo}`}
          </span>
        </span>
      </Titulo>
      <p className="mt-4 text-xl leading-7 text-niebla">{MOTIVO_FINAL[resultado.motivo]}</p>

      <table className="mt-8 w-full text-lg">
        <caption className="sr-only">Clasificación</caption>
        <thead>
          <tr className="text-right text-[15px] text-niebla">
            <th scope="col" className="pb-2 text-left font-normal">
              Jugador
            </th>
            <th scope="col" className="pb-2 pl-2 font-normal">
              Territorios
            </th>
            <th scope="col" className="pb-2 pl-2 font-normal">
              Tropas
            </th>
            <th scope="col" className="pb-2 pl-2 font-normal">
              Puntos
            </th>
          </tr>
        </thead>
        <tbody>
          {resultado.clasificacion.map((fila) => {
            const j = jugadorDe(vista, fila.jugadorId);
            return (
              <tr key={fila.jugadorId} className="border-t border-noche-3 text-right">
                <th scope="row" className="py-3 text-left">
                  <span className="flex items-center gap-2">
                    {j && <Simbolo asiento={j.asiento} />}
                    <span className="[overflow-wrap:anywhere]">
                      {fila.jugadorId === vista.yo ? 'Tú' : j?.apodo}
                    </span>
                    {j?.esBot && <EtiquetaBot />}
                  </span>
                </th>
                <td>{fila.territorios}</td>
                <td>{fila.tropas}</td>
                <td className="text-2xl font-bold">{fila.puntos}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="mt-8 grid ancha:mt-auto">
        <button
          type="button"
          className="boton boton-brasa h-14.5 text-xl"
          onClick={() => navegar('/')}
        >
          Volver al inicio
        </button>
      </div>
    </Lamina>
  );
}

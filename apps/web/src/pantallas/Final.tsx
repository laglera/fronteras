import { NOMBRE_JUEGO, type Resultado, type VistaPartida } from '@fronteras/shared';
import { jugadorDe, Simbolo } from '../jugadores';
import { Mapa } from '../mapa/Mapa';
import { navegar } from '../ruta';
import { MOTIVO_FINAL } from '../textos';

export function Final({ vista, resultado }: { vista: VistaPartida; resultado: Resultado }) {
  const ganador = resultado.ganador && jugadorDe(vista, resultado.ganador);
  return (
    <main className="mx-auto grid max-w-[1300px] items-start gap-6 p-4 lg:grid-cols-[26rem_minmax(0,1fr)] lg:gap-10 lg:p-10">
      <div>
        <p className="font-bold text-tinta-2">{NOMBRE_JUEGO}. Fin de la partida</p>
        <h1 className="mt-1 flex items-center gap-3 text-5xl leading-none font-black">
          {ganador && <Simbolo asiento={ganador.asiento} tamano={44} />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {!ganador ? 'Empate' : ganador.id === vista.yo ? 'Has ganado' : `Gana ${ganador.apodo}`}
          </span>
        </h1>
        <p className="mt-3 text-lg">{MOTIVO_FINAL[resultado.motivo]}</p>

        <table className="mt-5 w-full border-y-2 border-tinta">
          <caption className="sr-only">Clasificación</caption>
          <thead>
            <tr className="border-b border-tinta text-right">
              <th scope="col" className="py-1.5 text-left">
                Jugador
              </th>
              <th scope="col" className="pl-2">
                Territorios
              </th>
              <th scope="col" className="pl-2">
                Tropas
              </th>
              <th scope="col" className="pl-2">
                Puntos
              </th>
            </tr>
          </thead>
          <tbody>
            {resultado.clasificacion.map((fila, i) => {
              const j = jugadorDe(vista, fila.jugadorId);
              return (
                <tr key={fila.jugadorId} className="border-b border-linea text-right text-lg">
                  <th scope="row" className="py-2 text-left font-normal">
                    <span className="flex items-center gap-1.5">
                      <span className="w-4 text-tinta-2">{i + 1}</span>
                      {j && <Simbolo asiento={j.asiento} />}
                      <b className="[overflow-wrap:anywhere]">
                        {fila.jugadorId === vista.yo ? 'Tú' : j?.apodo}
                      </b>
                    </span>
                  </th>
                  <td>{fila.territorios}</td>
                  <td>{fila.tropas}</td>
                  <td className="font-black">{fila.puntos}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button
          type="button"
          className="boton boton-principal mt-6 w-full"
          onClick={() => navegar('/')}
        >
          Volver al inicio
        </button>
      </div>
      <Mapa vista={vista} />
    </main>
  );
}

import type { Resultado, VistaPartida } from '@fronteras/shared';
import { useRef, useState } from 'react';
import { useAlto } from '../ganchos';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { Mapamundi } from '../mapa/Mapamundi';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { navegar } from '../ruta';
import { motivoFinal } from '../textos';
import { Lamina, Titulo } from './Lamina';
import { useRevancha, type Revancha } from './useRevancha';

interface Props {
  cliente: ClientePartida;
  estado: EstadoCliente;
  vista: VistaPartida;
  resultado: Resultado;
}

export function Final({ cliente, estado, vista, resultado }: Props) {
  const ganador = jugadorDe(vista, resultado.ganador);
  const revancha = useRevancha(cliente, estado);
  const [mirando, setMirando] = useState(false);
  const pie = useRef<HTMLDivElement>(null);
  const abajo = useAlto(pie, 120, mirando);

  if (mirando)
    return (
      <main className="relative h-dvh overflow-clip">
        <Mapamundi vista={vista} abajo={abajo} />
        <div
          ref={pie}
          className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-end gap-x-6 gap-y-2 bg-noche px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] estrecha:px-3"
        >
          <Situacion revancha={revancha} />
          <div className="flex gap-2.5 estrecha:w-full">
            <button
              type="button"
              autoFocus
              className="boton boton-acero h-13 flex-1 text-lg whitespace-nowrap"
              onClick={() => setMirando(false)}
            >
              Ver el resultado
            </button>
            <BotonRevancha revancha={revancha} className="h-13 flex-1 text-lg whitespace-nowrap" />
          </div>
        </div>
      </main>
    );

  return (
    <Lamina mapa={<Mapamundi vista={vista} />}>
      <p className="mb-2 text-lg text-niebla">Fin de la partida</p>
      <Titulo>
        <span className="flex items-center gap-3 text-[52px] estrecha:text-[42px]">
          {ganador && <Simbolo color={ganador.color} tamano={46} />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {!ganador ? 'Empate' : ganador.id === vista.yo ? 'Has ganado' : `Gana ${ganador.apodo}`}
          </span>
        </span>
      </Titulo>
      <p className="mt-4 text-xl leading-7 text-niebla">
        {motivoFinal(resultado.motivo, vista.jugadores.length)}
      </p>

      <div className="mt-6 grid gap-2.5">
        <BotonRevancha revancha={revancha} className="h-14.5 text-xl" />
        <Situacion revancha={revancha} />
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            className="boton boton-acero h-13 px-2 text-lg"
            onClick={() => setMirando(true)}
          >
            Mirar el mapa
          </button>
          <button
            type="button"
            className="boton boton-acero h-13 px-2 text-lg"
            onClick={() => navegar('/')}
          >
            Volver al inicio
          </button>
        </div>
      </div>

      <table className="mt-7 w-full text-lg">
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
          </tr>
        </thead>
        <tbody>
          {resultado.clasificacion.map((fila) => {
            const j = jugadorDe(vista, fila.jugadorId);
            const respuesta = revancha.respuestaDe(fila.jugadorId);
            return (
              <tr key={fila.jugadorId} className="border-t border-noche-3 text-right">
                <th scope="row" className="py-3 text-left">
                  <span className="flex items-center gap-2">
                    {j && <Simbolo color={j.color} />}
                    <span className="[overflow-wrap:anywhere]">
                      <span>{fila.jugadorId === vista.yo ? 'Tú' : j?.apodo}</span>
                      {respuesta && (
                        <span className="block text-[15px] leading-5 font-normal text-niebla">
                          {respuesta}
                        </span>
                      )}
                    </span>
                    {j?.esBot && <EtiquetaBot />}
                  </span>
                </th>
                <td className="text-2xl font-bold">{fila.territorios}</td>
                <td>{fila.tropas}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Lamina>
  );
}

function BotonRevancha({ revancha, className }: { revancha: Revancha; className: string }) {
  if (revancha.sinMi) return null;
  return (
    <button
      type="button"
      className={`boton boton-brasa ${className}`}
      disabled={revancha.ocupado || revancha.acepto}
      onClick={revancha.pedir}
    >
      {revancha.acepto ? 'Esperando a los demás' : 'Revancha'}
    </button>
  );
}

function Situacion({ revancha }: { revancha: Revancha }) {
  const { segundos, aceptan, presentes, sinMi } = revancha;
  return (
    <p className="text-[17px] leading-6 text-niebla estrecha:text-base">
      <span role="status">
        {sinMi ? (
          'La revancha ha empezado sin ti.'
        ) : segundos !== null ? (
          <b className="text-white">
            {aceptan} de {presentes} {aceptan === 1 ? 'quiere' : 'quieren'} revancha.
          </b>
        ) : presentes > 1 ? (
          'En esta sala y con tu color, pero con otro reparto. Un bot ocupa el puesto de quien no quiera.'
        ) : (
          'En esta sala y con tu color, pero con otro reparto. Jugarás contra bots.'
        )}
      </span>
      {segundos !== null && ` Empieza en ${segundos} s, o antes si aceptáis todos.`}
    </p>
  );
}

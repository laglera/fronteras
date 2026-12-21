import { BALANCE, type VistaPartida } from '@fronteras/shared';
import { useSegundos } from '../ganchos';
import { jugadorDe, Simbolo } from '../jugadores';
import { conSigno } from '../textos';

interface Props {
  vista: VistaPartida;
  finTurnoMs: number | null;
  desfaseMs: number;
  ocupado: boolean;
  alTerminar: () => void;
}

const APURO_S = 10;

export function Cabecera({ vista, finTurnoMs, desfaseMs, ocupado, alTerminar }: Props) {
  const segundos = useSegundos(finTurnoMs, desfaseMs);
  const yo = jugadorDe(vista, vista.yo);
  const activo = jugadorDe(vista, vista.turno.jugadorId);
  const mio = vista.turno.jugadorId === vista.yo;
  const apuro = segundos !== null && segundos <= APURO_S;
  const parte = segundos === null ? 0 : Math.min(1, (segundos * 1000) / BALANCE.turno.duracionMs);

  return (
    <header
      className={`sticky top-0 z-20 border-b-2 border-tinta ${mio ? 'sobre-tinta bg-tinta text-papel' : 'bg-papel'}`}
    >
      <div className="mx-auto grid max-w-[1500px] grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-3 py-2 lg:grid-cols-[auto_auto_1fr_auto] lg:gap-x-8 lg:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {activo && (
            <span className={mio ? 'rounded-sm bg-papel p-1 leading-none' : 'p-1 leading-none'}>
              <Simbolo asiento={activo.asiento} tamano={26} />
            </span>
          )}
          <p className="min-w-0 truncate text-2xl leading-tight font-black" aria-live="polite">
            {mio ? 'Tu turno' : `Turno de ${activo?.apodo ?? '…'}`}
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 lg:justify-start">
          {segundos !== null && (
            <p
              role="timer"
              aria-label={`Quedan ${segundos} segundos`}
              className={`w-14 px-1 text-center text-2xl leading-tight font-black ${apuro ? 'bg-magenta text-papel' : ''}`}
            >
              {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
            </p>
          )}
          {mio && (
            <button
              type="button"
              className="boton px-3 lg:hidden"
              disabled={ocupado}
              onClick={alTerminar}
            >
              Terminar
              <span className="max-[430px]:sr-only"> turno</span>
            </button>
          )}
        </div>

        <dl className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-5 lg:col-span-1 lg:justify-end lg:gap-x-8 lg:text-lg">
          <Dato nombre="Ronda" valor={vista.ronda} nota={`de ${BALANCE.partida.rondas}`} />
          {yo && !yo.eliminado && (
            <>
              <Dato nombre="Oro" valor={yo.oro} nota={conSigno(yo.prevision.oro)} previsto />
              <Dato
                nombre="Comida"
                valor={yo.comida}
                nota={conSigno(yo.prevision.comida)}
                previsto
              />
            </>
          )}
        </dl>
        {mio && (
          <button
            type="button"
            className="boton hidden lg:inline-flex"
            disabled={ocupado}
            onClick={alTerminar}
          >
            Terminar turno
          </button>
        )}
      </div>
      <div aria-hidden="true" className={`h-1.5 ${mio ? 'bg-tinta-2' : 'bg-papel-2'}`}>
        <div
          className={`h-full origin-left ${apuro ? 'bg-magenta' : mio ? 'bg-agua' : 'bg-borde'}`}
          style={{ transform: `scaleX(${parte})` }}
        />
      </div>
    </header>
  );
}

function Dato(p: { nombre: string; valor: number; nota: string; previsto?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5" title={p.previsto ? 'Previsión para tu próximo turno' : undefined}>
      <dt>{p.nombre}</dt>
      <dd>
        <b className="text-xl leading-none font-black lg:text-2xl">{p.valor}</b>{' '}
        <span>
          {p.nota}
          {p.previsto && <span className="sr-only"> en tu próximo turno</span>}
        </span>
      </dd>
    </div>
  );
}

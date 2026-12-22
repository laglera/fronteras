import { BALANCE, type JugadorVista, type VistaPartida } from '@fronteras/shared';
import type { Ref } from 'react';
import { useSegundos } from '../ganchos';
import { EtiquetaBot, jugadorDe, nombreSimbolo, Simbolo } from '../jugadores';
import type { Sala } from '../red/tipos';
import { conSigno, NOMBRE_PACTO, plural, reloj } from '../textos';
import { IconoPacto } from './Iconos';

interface Props {
  ref: Ref<HTMLElement>;
  vista: VistaPartida;
  sala: Sala | null;
  finTurnoMs: number | null;
  desfaseMs: number;
  alAbrirMarcador: () => void;
}

const APURO_S = 10;

export function BarraSuperior({ ref, vista, sala, finTurnoMs, desfaseMs, alAbrirMarcador }: Props) {
  const segundos = useSegundos(finTurnoMs, desfaseMs);
  const yo = jugadorDe(vista, vista.yo);
  const activo = jugadorDe(vista, vista.turno.jugadorId);
  const mio = vista.turno.jugadorId === vista.yo;
  const apuro = segundos !== null && segundos <= APURO_S;

  return (
    <header
      ref={ref}
      className="absolute inset-x-0 top-0 z-20 flex min-h-15 flex-wrap items-center justify-between gap-x-6 gap-y-1.5 bg-noche px-6 py-2 estrecha:gap-x-3 estrecha:px-3 baja:min-h-0 baja:flex-nowrap baja:py-1"
    >
      <div className="flex min-w-0 items-baseline gap-3 estrecha:gap-2">
        <p className="min-w-0 truncate text-xl font-bold estrecha:text-lg" aria-live="polite">
          {mio ? 'Tu turno' : `Turno de ${activo?.apodo ?? '…'}`}
        </p>
        {segundos !== null && (
          <p
            role="timer"
            aria-label={`Quedan ${segundos} segundos`}
            className={`rounded-[4px] text-3xl leading-none font-bold estrecha:text-2xl ${apuro ? 'bg-brasa px-1.5 text-noche' : ''}`}
          >
            {reloj(segundos)}
          </p>
        )}
      </div>

      <ul
        aria-label="Jugadores"
        className="flex min-w-0 flex-wrap items-center justify-center gap-x-1 estrecha:order-last estrecha:grid estrecha:w-full estrecha:auto-cols-fr estrecha:grid-flow-col baja:order-none baja:flex baja:w-auto baja:flex-nowrap"
      >
        {vista.jugadores.map((j) => (
          <Ficha key={j.id} vista={vista} jugador={j} sala={sala} alAbrir={alAbrirMarcador} />
        ))}
      </ul>

      <dl className="flex items-baseline gap-5.5 text-lg estrecha:gap-3 estrecha:text-base">
        <Dato nombre="Ronda" valor={vista.ronda} nota={`de ${BALANCE.partida.rondas}`} />
        {yo && !yo.eliminado && (
          <>
            <Dato nombre="Oro" valor={yo.oro} nota={conSigno(yo.prevision.oro)} previsto />
            <Dato nombre="Comida" valor={yo.comida} nota={conSigno(yo.prevision.comida)} previsto />
          </>
        )}
      </dl>
    </header>
  );
}

function Dato(p: { nombre: string; valor: number; nota: string; previsto?: boolean }) {
  return (
    <div
      className="flex items-baseline gap-1.5 estrecha:flex-col estrecha:gap-0"
      title={p.previsto ? 'Previsión para tu próximo turno' : undefined}
    >
      <dt className="estrecha:text-[13px] estrecha:leading-none estrecha:text-niebla">
        {p.nombre}
      </dt>
      <dd className="whitespace-nowrap">
        <b>{p.valor}</b> <span className="ml-0.5">{p.nota}</span>
        {p.previsto && <span className="sr-only"> en tu próximo turno</span>}
      </dd>
    </div>
  );
}

interface PropsFicha {
  vista: VistaPartida;
  jugador: JugadorVista;
  sala: Sala | null;
  alAbrir: () => void;
}

function Ficha({ vista, jugador: j, sala, alAbrir }: PropsFicha) {
  const presencia = sala?.participantes.find((p) => p.id === j.id);
  const turno = vista.turno.jugadorId === j.id && vista.fase === 'enCurso';
  const pactos = vista.pactos.filter(
    (p) => j.id !== vista.yo && p.jugadores.includes(vista.yo) && p.jugadores.includes(j.id),
  );
  const situacion = j.eliminado
    ? 'Eliminado'
    : presencia?.sustituidoPorBot
      ? 'Juega un bot'
      : presencia && !j.esBot && !presencia.conectado
        ? 'Sin conexión'
        : null;
  const descripcion = [
    `${nombreSimbolo(j.asiento)}: ${j.id === vista.yo ? 'Tú' : j.apodo}`,
    j.esBot && 'Bot',
    plural(j.numTerritorios, 'territorio', 'territorios'),
    situacion,
    ...pactos.map((p) => NOMBRE_PACTO[p.tipo]),
  ];
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-label={descripcion.filter(Boolean).join(', ')}
        aria-current={turno ? 'true' : undefined}
        onClick={alAbrir}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-[6px] px-3.5 text-lg hover:bg-noche-2 aria-current:bg-white aria-current:text-noche estrecha:w-full estrecha:flex-wrap estrecha:content-center estrecha:gap-x-1 estrecha:gap-y-0 estrecha:px-1.5 estrecha:text-[15px] baja:w-auto baja:flex-nowrap"
      >
        <Simbolo asiento={j.asiento} />
        <span
          className={`max-w-44 truncate estrecha:min-w-0 estrecha:flex-1 estrecha:text-left ${turno ? 'font-bold' : ''} ${j.eliminado ? 'line-through' : ''}`}
        >
          {/* La etiqueta ya dice que es un bot. */}
          {j.id === vista.yo ? 'Tú' : j.esBot ? j.apodo.replace(/^Bot /, '') : j.apodo}
        </span>
        <b>{j.numTerritorios}</b>
        {(j.esBot || situacion || pactos.length > 0) && (
          <span className="flex min-w-0 items-center gap-1.5 text-[15px] estrecha:w-full estrecha:gap-1 estrecha:text-[13px] baja:w-auto">
            {j.esBot && <EtiquetaBot claro={turno} />}
            {situacion && <span className="truncate">{situacion}</span>}
            {pactos.map((p) => (
              <span
                key={p.id}
                className="flex min-w-0 items-center gap-1"
                title={NOMBRE_PACTO[p.tipo]}
              >
                <IconoPacto tipo={p.tipo} />
                <span className="truncate estrecha:hidden">{NOMBRE_PACTO[p.tipo]}</span>
              </span>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}

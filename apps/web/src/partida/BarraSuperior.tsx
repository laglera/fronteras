import {
  BALANCE,
  territoriosParaGanar,
  type JugadorVista,
  type VistaPartida,
} from '@fronteras/shared';
import type { Ref } from 'react';
import { useSegundos } from '../ganchos';
import {
  colorDe,
  EtiquetaBot,
  jugadorDe,
  nombreCorto,
  nombreSimbolo,
  Simbolo,
  sobreColorDe,
} from '../jugadores';
import type { Sala } from '../red/tipos';
import { plural, reloj, sinAtaques } from '../textos';
import { IconoAlianza } from './Iconos';
import { Ganas } from './Recuadro';

interface Props {
  ref: Ref<HTMLElement>;
  vista: VistaPartida;
  sala: Sala | null;
  finTurnoMs: number | null;
  desfaseMs: number;
  alAbrirMarcador: () => void;
  /** «Ganas +9 por turno», mientras el recuadro de abajo enseña otra cosa. */
  ganas: { abierto: boolean; alAbrir: () => void } | null;
}

const APURO_S = 10;

export function BarraSuperior(props: Props) {
  const { ref, vista, sala, finTurnoMs, desfaseMs, alAbrirMarcador, ganas } = props;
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
      <div className="flex min-w-0 items-baseline gap-3 estrecha:min-h-10 estrecha:flex-1 estrecha:basis-0 estrecha:items-center estrecha:gap-2 baja:min-h-0 baja:flex-none">
        <p
          // En un móvil, el nombre baja a otra línea antes que cortarse.
          className="min-w-0 truncate text-xl font-bold estrecha:line-clamp-2 estrecha:text-lg estrecha:leading-5 estrecha:whitespace-normal baja:block baja:max-w-36 baja:whitespace-nowrap"
          aria-live="polite"
        >
          {mio ? 'Tu turno' : `Turno de ${activo ? nombreCorto(activo) : '…'}`}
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

      <div className="flex items-center gap-4 text-lg estrecha:gap-3 estrecha:text-base">
        {sinAtaques(vista) ? (
          <p className="ronda" data-aviso>
            <span>Ronda {vista.ronda}:</span> <b>sin ataques</b>
          </p>
        ) : (
          <p className="ronda">
            <span>Ronda</span>{' '}
            <span>
              <b>{vista.ronda}</b> de {BALANCE.partida.rondas}
            </span>
          </p>
        )}
        {ganas && yo && !yo.eliminado && <Ganas jugador={yo} {...ganas} />}
      </div>
    </header>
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
  const aliado = vista.pactos.some(
    (p) => j.id !== vista.yo && p.jugadores.includes(vista.yo) && p.jugadores.includes(j.id),
  );
  const meta = territoriosParaGanar(vista.jugadores.length);
  const situacion = j.eliminado
    ? 'Eliminado'
    : presencia?.sustituidoPorBot
      ? 'Juega un bot'
      : presencia && !j.esBot && !presencia.conectado
        ? 'Sin conexión'
        : null;
  const soyYo = j.id === vista.yo;
  const descripcion = [
    `${nombreSimbolo(j.asiento)}: ${soyYo ? 'Tú' : j.apodo}`,
    j.esBot && 'Bot',
    plural(j.numTerritorios, 'territorio', 'territorios') +
      (soyYo ? ` de los ${meta} que dan la victoria` : ''),
    situacion,
    aliado && 'Alianza contigo',
  ];
  return (
    <li className={soyYo ? 'baja:shrink-0' : 'min-w-0'}>
      <button
        type="button"
        aria-label={descripcion.filter(Boolean).join(', ')}
        aria-current={turno ? 'true' : undefined}
        onClick={alAbrir}
        // La propia va siempre de su color; en su turno, además, con borde.
        style={soyYo ? { background: colorDe(j.asiento), color: sobreColorDe(j.asiento) } : undefined}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-[6px] px-3.5 text-lg max-xl:px-2 hover:bg-noche-2 aria-current:bg-white aria-current:text-noche aria-current:inset-ring-3 aria-current:inset-ring-white estrecha:aria-current:inset-ring-2 estrecha:w-full estrecha:flex-wrap estrecha:content-center estrecha:gap-x-1 estrecha:gap-y-0 estrecha:px-1.5 estrecha:text-[15px] baja:w-auto baja:flex-nowrap"
      >
        <Simbolo asiento={j.asiento} plano={soyYo} />
        <span
          className={`${soyYo ? 'shrink-0' : 'max-w-44 max-xl:max-w-28'} truncate estrecha:min-w-0 estrecha:flex-1 estrecha:text-left baja:flex-auto baja:max-w-24 ${turno ? 'font-bold' : ''} ${j.eliminado ? 'line-through' : ''}`}
        >
          {soyYo ? 'Tú' : nombreCorto(j)}
        </span>
        {/* En un móvil, debajo: así cabe el nombre. */}
        <span className="flex min-w-0 items-center gap-1.5 text-[15px] estrecha:w-full estrecha:gap-1 estrecha:text-[13px] baja:w-auto">
          <b className="shrink-0 text-lg estrecha:text-[15px] estrecha:leading-5">
            {j.numTerritorios}
            {soyYo && ` de ${meta}`}
          </b>
          {j.esBot && <EtiquetaBot claro={turno} />}
          {/* Con el nombre tachado y 0 territorios ya se entiende si falta sitio. */}
          {situacion && (
            <span className={`truncate ${j.eliminado ? 'max-[1360px]:hidden' : ''}`}>{situacion}</span>
          )}
          {aliado && (
            <span className="flex min-w-0 items-center gap-1" title="Alianza">
              <IconoAlianza />
              <span className="truncate max-[1360px]:hidden">Alianza</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

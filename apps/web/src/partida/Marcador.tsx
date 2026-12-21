import { BALANCE, type VistaPartida } from '@fronteras/shared';
import { nombreSimbolo, Simbolo } from '../jugadores';
import type { Sala } from '../red/tipos';
import { NOMBRE_PACTO } from '../textos';

const COLUMNAS = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' } as const;

/** Leyenda del mapa: quién es quién y cómo va. */
export function Marcador({ vista, sala }: { vista: VistaPartida; sala: Sala | null }) {
  const n = vista.jugadores.length as 2 | 3 | 4;
  return (
    <section aria-label="Marcador">
      <ul className={`grid ${COLUMNAS[n]} border border-tinta bg-papel`}>
        {vista.jugadores.map((j) => {
          const presencia = sala?.participantes.find((p) => p.id === j.id);
          const pacto = vista.pactos.find(
            (p) => j.id !== vista.yo && p.jugadores.includes(vista.yo) && p.jugadores.includes(j.id),
          );
          const estado = j.eliminado
            ? 'Eliminado'
            : j.esBot
              ? 'Bot'
              : presencia?.sustituidoPorBot
                ? 'Juega un bot'
                : presencia && !presencia.conectado
                  ? 'Sin conexión'
                  : pacto
                    ? NOMBRE_PACTO[pacto.tipo]
                    : null;
          const turno = vista.turno.jugadorId === j.id && vista.fase === 'enCurso';
          return (
            <li
              key={j.id}
              aria-current={turno ? 'true' : undefined}
              className={`min-w-0 border-linea px-1.5 py-1 not-first:border-l sm:px-3 sm:py-1.5 ${turno ? 'bg-tinta text-papel' : ''} ${j.eliminado ? 'bg-papel-2' : ''}`}
            >
              <p className="flex items-center gap-1 sm:gap-1.5">
                <Simbolo asiento={j.asiento} tamano={17} />
                <span className="sr-only">{nombreSimbolo(j.asiento)}: </span>
                <b className={`truncate ${j.eliminado ? 'line-through' : ''}`}>
                  {j.id === vista.yo ? 'Tú' : j.apodo}
                </b>
                {estado && (
                  <span className="ml-auto shrink-0 text-base max-sm:hidden">{estado}</span>
                )}
              </p>
              <p className="text-sm leading-tight sm:text-base">
                <b>{j.numTerritorios}</b>
                <span className="sr-only"> de </span>
                <span aria-hidden="true">/</span>
                {BALANCE.partida.territoriosParaGanar}{' '}
                <span className="sm:hidden" aria-hidden="true">
                  terr.
                </span>
                <span className="max-sm:sr-only">territorios</span>
              </p>
              <p className="text-sm leading-tight sm:text-base">
                <b>{j.puntos}</b> puntos
                <span className="max-lg:hidden">
                  , <b>{j.numTropas}</b> tropas
                </span>
              </p>
              {estado && <p className="truncate text-sm leading-tight sm:hidden">{estado}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

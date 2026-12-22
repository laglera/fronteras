import { BALANCE } from '@fronteras/shared';
import type { ReactNode } from 'react';
import { NOMBRE_PASO, PASOS, type Paso } from './pasos';

const { partida, turno, reclutar, poblacion } = BALANCE;

const PASO: Record<Paso, string> = {
  reclutar: `Toca tus territorios para sumar tropas. Cada una cuesta ${reclutar.oroPorTropa} de oro.`,
  atacar: 'Toca un territorio tuyo y luego a quién atacas. El mapa te dice si lo conquistas.',
  mover: 'Lleva tropas a tus fronteras. Las que mueves ya no hacen nada más en ese turno.',
};

/** Todo lo necesario para jugar, en una sola pantalla. */
export function ComoSeJuega({ alRepetir }: { alRepetir: () => void }) {
  return (
    <div className="grid gap-5 text-[17px] leading-snug estrecha:gap-3.5 estrecha:text-base estrecha:leading-snug">
      <Apartado titulo="Objetivo">
        <p>
          Consigue <b>{partida.territoriosParaGanar} territorios</b> o ten{' '}
          <b>más puntos tras {partida.rondas} rondas</b>. Cada territorio da{' '}
          {partida.puntosPorTerritorio} puntos, y su población, algunos más.
        </p>
      </Apartado>
      <Apartado titulo={`Tu turno: 3 pasos en ${turno.duracionMs / 1000} segundos`}>
        <ol className="grid gap-2.5 estrecha:gap-2">
          {PASOS.map((paso, i) => (
            <li key={paso} className="flex gap-3">
              <span
                aria-hidden="true"
                className="mt-px grid size-6 shrink-0 place-items-center rounded-full bg-white text-[15px] leading-none font-bold text-noche"
              >
                {i + 1}
              </span>
              <p>
                <b>{NOMBRE_PASO[paso]}.</b> {PASO[paso]}
              </p>
            </li>
          ))}
        </ol>
      </Apartado>
      <Apartado titulo="La regla que lo cambia todo">
        <p className="text-xl leading-6 font-bold estrecha:text-lg estrecha:leading-6">
          Para quedarte un territorio necesitas tropas suficientes para controlar a su población.
        </p>
        <p className="mt-1.5 text-niebla">
          Hace falta 1 tropa por cada {poblacion.divisorGuarnicion} de población. Si faltan, baja su
          lealtad y puede rebelarse.
        </p>
      </Apartado>
      <button type="button" className="boton boton-acero w-full" onClick={alRepetir}>
        Repetir los avisos de cada paso
      </button>
    </div>
  );
}

function Apartado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 font-bold text-ocaso">{titulo}</h3>
      {children}
    </section>
  );
}

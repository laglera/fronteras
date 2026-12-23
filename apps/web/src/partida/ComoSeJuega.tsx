import { BALANCE } from '@fronteras/shared';
import type { ReactNode } from 'react';
import { IconoAviso, IconoCapital, IconoFronteraCerrada, IconoRuta } from './Iconos';

const { partida, turno, reclutar, fortificar, poblacion } = BALANCE;

const ORDENES = [
  {
    nombre: 'Atacar',
    texto: 'toca un territorio ajeno. Verás si lo conquistas o cuántas tropas te faltan.',
  },
  {
    nombre: 'Reclutar',
    texto: `toca un territorio tuyo. Cada tropa cuesta ${reclutar.oroPorTropa} de oro y puede atacar en el mismo turno.`,
  },
  {
    nombre: 'Mover',
    texto: 'toca un territorio tuyo. Las tropas que mueves ya no hacen nada más en ese turno.',
  },
];

const SIMBOLOS = [
  { nombre: 'Capital', icono: <IconoCapital /> },
  { nombre: 'Ruta por mar', icono: <IconoRuta /> },
  { nombre: 'Frontera cerrada', icono: <IconoFronteraCerrada /> },
  { nombre: 'Tiene un problema', icono: <IconoAviso /> },
];

/** Todo lo necesario para jugar, en una sola pantalla. */
export function ComoSeJuega({ alRepetir }: { alRepetir: () => void }) {
  return (
    <div className="grid gap-3.5 text-base leading-snug">
      <Apartado titulo="Objetivo">
        <p>
          Consigue <b>{partida.territoriosParaGanar} territorios</b> o{' '}
          <b>más puntos tras {partida.rondas} rondas</b>. Dan puntos tus territorios y su población.
        </p>
      </Apartado>
      <Apartado titulo={`Tu turno: ${turno.duracionMs / 1000} segundos, en el orden que quieras`}>
        <ul className="grid gap-2">
          {ORDENES.map(({ nombre, texto }) => (
            <li key={nombre}>
              <b>{nombre}:</b> {texto}
            </li>
          ))}
        </ul>
      </Apartado>
      <Apartado titulo="Oro">
        <p>
          Tus territorios dan oro en cada turno, más cuanta más población y lealtad tienen. Sirve
          para reclutar y para fortificar, que cuesta {fortificar.oroPorNivel}.
        </p>
      </Apartado>
      <Apartado titulo="La regla que lo cambia todo">
        <p className="text-lg leading-6 font-bold">
          Para quedarte un territorio necesitas tropas suficientes para controlar a su población.
        </p>
        <p className="mt-1 text-niebla">
          Hace falta 1 tropa por cada {poblacion.divisorGuarnicion} de población. Si faltan, baja su
          lealtad y puede rebelarse.
        </p>
      </Apartado>
      <Apartado titulo="En el mapa">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {SIMBOLOS.map(({ nombre, icono }) => (
            <li key={nombre} className="flex items-center gap-1.5">
              {icono}
              {nombre}
            </li>
          ))}
        </ul>
      </Apartado>
      <button type="button" className="boton boton-acero w-full" onClick={alRepetir}>
        Repetir el aviso del primer turno
      </button>
    </div>
  );
}

function Apartado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 font-bold text-ocaso">{titulo}</h3>
      {children}
    </section>
  );
}

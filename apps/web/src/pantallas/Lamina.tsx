import { MAPA, NOMBRE_JUEGO, TERRITORIO_IDS, type Cuadrante } from '@fronteras/shared';
import type { ReactNode } from 'react';
import { Agua } from '../mapa/Mapa';
import { GEOMETRIA_AMPLIA as g } from '../mapa/geometria';
import { colorDe } from '../jugadores';

const TINTE: Record<Cuadrante, number> = { no: 0, ne: 1, so: 2, se: 3 };

/** El mapa como lámina, con el nombre del juego rotulado sobre las cuatro regiones. */
function MapaRotulado() {
  const cuadrante = (id: (typeof TERRITORIO_IDS)[number]) => MAPA[id].cuadrante;
  const y = g.alto / 2;
  return (
    <svg
      viewBox={`0 0 ${g.ancho} ${g.alto}`}
      preserveAspectRatio="xMidYMid meet"
      className="mapa absolute inset-0 h-full!"
      aria-hidden="true"
    >
      <Agua g={g} />
      {TERRITORIO_IDS.map((id) => (
        <path
          key={id}
          d={g.contornos[id]}
          fill={colorDe(TINTE[cuadrante(id)])}
          fillOpacity="0.42"
        />
      ))}
      {g.lados.map(({ camino, territorios: [a, b] }) => {
        const frontera = b !== null && cuadrante(a) !== cuadrante(b);
        return (
          <path
            key={camino}
            d={camino}
            fill="none"
            stroke="var(--color-tinta)"
            strokeWidth={b === null ? 1.8 : frontera ? 3 : 1}
            strokeDasharray={b === null ? undefined : frontera ? '11 4 2.500 4' : '1.500 4'}
          />
        );
      })}
      <path id="linea-rotulo" d={`M110 ${y + 82}Q${g.ancho / 2} ${y - 60} ${g.ancho - 110} ${y + 82}`} fill="none" />
      <text
        fontSize="104"
        fontWeight="900"
        className="rotulo"
        style={{ strokeWidth: 9, textAnchor: 'start' }}
      >
        <textPath href="#linea-rotulo" textLength={g.ancho - 210} lengthAdjust="spacing">
          {NOMBRE_JUEGO}
        </textPath>
      </text>
    </svg>
  );
}

/** Composición de las pantallas previas a la partida: lámina y cartela. */
export function Lamina({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-agua lg:grid-cols-[minmax(0,1fr)_30rem]">
      <div className="relative min-h-60 lg:min-h-0">
        <MapaRotulado />
      </div>
      <div className="border-t-2 border-tinta bg-papel px-4 py-6 sm:px-8 lg:border-t-0 lg:border-l-2 lg:py-12">
        <div className="mx-auto max-w-md">{children}</div>
      </div>
    </main>
  );
}

import { TERRITORIO_IDS } from '@fronteras/shared';
import { LIENZO, TERRITORIOS } from './datos';
import { useFondo } from './fondos';

/** Europa y África de noche, para las pantallas previas a la partida. */
export function Noche() {
  const imagen = useFondo('noche');
  return (
    <svg
      viewBox="508 91 450 431"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 size-full"
      aria-hidden="true"
    >
      <rect x="-500" width="2500" height="1200" fill="#0b1931" />
      {imagen ? (
        <image
          href={imagen}
          width={LIENZO.ancho}
          height={LIENZO.alto}
          preserveAspectRatio="none"
          className="surgir"
        />
      ) : (
        <g fill="#1c2c46" stroke="#2a3f5e" strokeWidth="0.8" strokeLinejoin="round">
          {TERRITORIO_IDS.map((id) => (
            <path key={id} d={TERRITORIOS[id].contorno} />
          ))}
        </g>
      )}
    </svg>
  );
}

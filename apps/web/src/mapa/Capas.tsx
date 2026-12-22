import { TERRITORIO_IDS, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { memo } from 'react';
import { colorDe, jugadorDe } from '../jugadores';
import {
  FRONTERAS_CERRADAS,
  LIENZO,
  RUTAS_MARITIMAS,
  TERRITORIOS,
  type Punto,
} from './datos';

/** Contornos y degradados que comparten todas las capas. */
export const Definiciones = memo(function Definiciones() {
  return (
    <defs>
      {TERRITORIO_IDS.map((id) => (
        <path key={id} id={`tierra-${id}`} d={TERRITORIOS[id].contorno} />
      ))}
      {TERRITORIO_IDS.map((id) => (
        <clipPath key={id} id={`recorte-${id}`}>
          <use href={`#tierra-${id}`} />
        </clipPath>
      ))}
      {/* Del hielo al desierto y a la selva: sin imagen de fondo, la tierra cambia con la latitud. */}
      <linearGradient id="relieve-liso" gradientUnits="userSpaceOnUse" x1="0" y1="60" x2="0" y2="754">
        <stop offset="0" stopColor="#dfe6e6" />
        <stop offset="0.16" stopColor="#a9b3a0" />
        <stop offset="0.3" stopColor="#7d8a63" />
        <stop offset="0.42" stopColor="#b3a37c" />
        <stop offset="0.5" stopColor="#c9b388" />
        <stop offset="0.6" stopColor="#61713f" />
        <stop offset="0.68" stopColor="#61713f" />
        <stop offset="0.8" stopColor="#b39a6c" />
        <stop offset="1" stopColor="#8f957d" />
      </linearGradient>
      <radialGradient id="mar-liso" gradientUnits="userSpaceOnUse" cx="720" cy="400" r="900">
        <stop offset="0" stopColor="#26567c" />
        <stop offset="1" stopColor="#173853" />
      </radialGradient>
      {/* El mar cubre lo que queda al sur de los territorios. */}
      <linearGradient id="mar-del-sur" gradientUnits="userSpaceOnUse" x1="0" y1="695" x2="0" y2="750">
        <stop offset="0" stopColor="#1f4869" stopOpacity="0" />
        <stop offset="1" stopColor="#1f4869" />
      </linearGradient>
    </defs>
  );
});

const usarTodos = TERRITORIO_IDS.map((id) => <use key={id} href={`#tierra-${id}`} />);

/** Mar y tierra. La imagen, si está, tapa el fondo liso. */
export const Fondo = memo(function Fondo({ imagen }: { imagen: string | null }) {
  return (
    <>
      <rect x="-3000" y="-3000" width="7440" height="6900" fill="url(#mar-liso)" />
      {imagen ? (
        <>
          <image
            href={imagen}
            width={LIENZO.ancho}
            height={LIENZO.alto}
            preserveAspectRatio="none"
          />
          <rect x="-3000" y="695" width="7440" height="3205" fill="url(#mar-del-sur)" />
        </>
      ) : (
        <>
          {[16, 9, 4].map((ancho) => (
            <g
              key={ancho}
              fill="none"
              stroke="#6fb0cf"
              strokeOpacity="0.13"
              strokeWidth={ancho}
              strokeLinejoin="round"
            >
              {usarTodos}
            </g>
          ))}
          <g fill="url(#relieve-liso)">{usarTodos}</g>
        </>
      )}
    </>
  );
});

/** Color de cada dueño, dejando ver el relieve, y contornos. */
export const Duenos = memo(function Duenos({ vista, escala }: { vista: VistaPartida; escala: number }) {
  const px = 1 / escala;
  const conDueno = TERRITORIO_IDS.flatMap((id) => {
    const jugador = jugadorDe(vista, vista.territorios[id].dueno);
    return jugador ? [{ id, color: colorDe(jugador.asiento) }] : [];
  });
  const neutrales = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === null);
  // Mitad visible, porque se recorta al contorno.
  const borde = 4.5 * escala ** (escala < 1 ? 0.5 : 0.25);
  return (
    <>
      <g opacity="0.62" style={{ mixBlendMode: 'color' }}>
        {conDueno.map(({ id, color }) => (
          <use key={id} href={`#tierra-${id}`} fill={color} />
        ))}
      </g>
      <g opacity="0.3">
        {conDueno.map(({ id, color }) => (
          <use key={id} href={`#tierra-${id}`} fill={color} />
        ))}
      </g>
      <g fill="none" strokeWidth={2 * borde * px} strokeLinejoin="round">
        {conDueno.map(({ id, color }) => (
          <use key={id} href={`#tierra-${id}`} stroke={color} clipPath={`url(#recorte-${id})`} />
        ))}
      </g>
      <g fill="none" stroke="#0a1a2c" strokeWidth={Math.min(1.6, 0.6 + escala * 0.6) * px} strokeLinejoin="round">
        {conDueno.map(({ id }) => (
          <use key={id} href={`#tierra-${id}`} />
        ))}
      </g>
      <g
        fill="none"
        stroke="#fff"
        strokeOpacity="0.92"
        strokeWidth={Math.min(1.8, 0.5 + escala * 0.8) * px}
        strokeLinejoin="round"
      >
        {neutrales.map((id) => (
          <use key={id} href={`#tierra-${id}`} />
        ))}
      </g>
    </>
  );
});

/** Curva entre dos puntos, arqueada hacia el norte. */
function arco([x1, y1]: Punto, [x2, y2]: Punto): string {
  const largo = Math.hypot(x2 - x1, y2 - y1);
  const signo = x2 >= x1 ? 1 : -1;
  const bombeo = Math.min(34, largo * 0.13);
  const cx = (x1 + x2) / 2 + (signo * (y2 - y1) * bombeo * 2) / largo;
  const cy = (y1 + y2) / 2 - (signo * (x2 - x1) * bombeo * 2) / largo;
  return `M${x1} ${y1}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}`;
}

const CAMINO_RUTAS = RUTAS_MARITIMAS.map(({ puntos: [a, b] }) => (a && b ? arco(a, b) : '')).join('');

export const Rutas = memo(function Rutas({ escala }: { escala: number }) {
  const px = 1 / escala;
  const lado = Math.min(1.3, 0.35 + escala * 0.65) * px;
  const grosor = Math.min(2.6, 1 + escala * 1.1) * px;
  return (
    <>
      <path
        d={CAMINO_RUTAS}
        fill="none"
        stroke="#fff"
        strokeOpacity="0.85"
        strokeWidth={grosor}
        strokeLinecap="round"
        strokeDasharray={`0 ${grosor * 2.6}`}
      />
      <path
        d={FRONTERAS_CERRADAS.flatMap(({ puntos }) =>
          puntos.map(
            ([x, y]) => `M${x} ${y - 6 * lado}l${7 * lado} ${11 * lado}h${-14 * lado}Z`,
          ),
        ).join('')}
        fill="#fff"
        stroke="#0a1a2c"
        strokeWidth={2.6 * lado}
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </>
  );
});

export interface EtiquetaMapa {
  texto: string;
  tono: 'bueno' | 'medio' | 'malo';
}

export interface Resaltado {
  origen: TerritorioId | null;
  destino: TerritorioId | null;
  /** Dónde se puede llevar la orden que se está preparando. */
  posibles: ReadonlySet<TerritorioId>;
}

export function Seleccion({ resaltado, escala }: { resaltado: Resaltado; escala: number }) {
  const px = 1 / escala;
  const { origen, destino, posibles } = resaltado;
  const trazo = { fill: 'none', stroke: '#fff', strokeLinejoin: 'round' } as const;
  return (
    <>
      {[...posibles].map(
        (id) =>
          id !== destino && (
            <use
              key={id}
              href={`#tierra-${id}`}
              {...trazo}
              fill="#fff"
              fillOpacity="0.08"
              strokeWidth={2 * px}
              strokeDasharray={`${3 * px} ${5 * px}`}
            />
          ),
      )}
      {origen && <use href={`#tierra-${origen}`} {...trazo} strokeWidth={2.8 * px} />}
      {destino && (
        <use
          href={`#tierra-${destino}`}
          {...trazo}
          fill="#fff"
          fillOpacity="0.22"
          strokeWidth={3.2 * px}
          strokeDasharray={`${9 * px} ${5 * px}`}
        />
      )}
    </>
  );
}

interface PropsFlecha {
  origen: TerritorioId;
  destino: TerritorioId;
  escala: number;
  color?: string;
}

/** Flecha curva del origen al destino, del mismo tamaño a cualquier escala. */
export function Flecha({ origen, destino, escala, color = '#fff' }: PropsFlecha) {
  const [x1, y1] = TERRITORIOS[origen].etiqueta.map((n) => n * escala) as [number, number];
  const [x2, y2] = TERRITORIOS[destino].etiqueta.map((n) => n * escala) as [number, number];
  const largo = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
  // Se arquea hacia el oeste, para no pasar por encima de los nombres.
  const lado = y2 >= y1 ? 1 : -1;
  const cx = (x1 + x2) / 2 - lado * (y2 - y1) * 0.42;
  const cy = (y1 + y2) / 2 + lado * (x2 - x1) * 0.42;
  const hacia = (x: number, y: number, dx: number, dy: number, d: number): [number, number] => {
    const l = Math.max(1, Math.hypot(dx - x, dy - y));
    return [x + ((dx - x) * d) / l, y + ((dy - y) * d) / l];
  };
  const aire = Math.min(22, largo * 0.22);
  const punta = Math.min(32, 8 + largo * 0.12);
  const [ax, ay] = hacia(x1, y1, cx, cy, largo * 0.22);
  const [bx, by] = hacia(x2, y2, cx, cy, aire);
  const [qx, qy] = hacia(bx, by, cx, cy, punta);
  const l = Math.max(1, Math.hypot(bx - qx, by - qy));
  const nx = (-(by - qy) / l) * punta * 0.58;
  const ny = ((bx - qx) / l) * punta * 0.58;
  const cuerpo = `M${ax} ${ay}Q${cx} ${cy} ${qx} ${qy}`;
  const cabeza = `M${qx + nx} ${qy + ny}L${bx} ${by}L${qx - nx} ${qy - ny}Z`;
  const grosor = punta * 0.36;
  return (
    <g transform={`scale(${1 / escala})`} strokeLinecap="round" strokeLinejoin="round">
      <g stroke="#0a1a2c">
        <path d={cuerpo} fill="none" strokeWidth={grosor + 5} />
        <path d={cabeza} strokeWidth="5" />
      </g>
      {color !== '#fff' && (
        <g stroke="#fff">
          <path d={cuerpo} fill="none" strokeWidth={grosor + 2.5} />
          <path d={cabeza} strokeWidth="2.5" />
        </g>
      )}
      <path d={cuerpo} fill="none" stroke={color} strokeWidth={grosor} />
      <path d={cabeza} fill={color} />
    </g>
  );
}

/** Zonas que responden al puntero. El teclado y los lectores usan los rótulos. */
export const Zonas = memo(function Zonas({ alElegir }: { alElegir: (id: TerritorioId) => void }) {
  return (
    <g fill="transparent" className="zonas">
      {TERRITORIO_IDS.map((id) => (
        <use key={id} href={`#tierra-${id}`} data-territorio={id} onClick={() => alElegir(id)} />
      ))}
    </g>
  );
});

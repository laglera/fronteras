import { TERRITORIO_IDS, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { memo, type MouseEvent } from 'react';
import { colorDe, jugadorDe } from '../jugadores';
import { etiquetaDe, LIENZO, LINDES, LINDES_CORTAS, nivelDe, RUTAS, TERRITORIOS, type Punto } from './datos';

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
        // Más tenue que el brillo de lo que se puede tocar, para no confundirlos.
        strokeOpacity="0.55"
        strokeWidth={Math.min(1.4, 0.4 + escala * 0.7) * px}
        strokeLinejoin="round"
      >
        {neutrales.map((id) => (
          <use key={id} href={`#tierra-${id}`} />
        ))}
      </g>
    </>
  );
});

const grosorLinde = (escala: number) => Math.min(1.25, 0.35 + escala * 0.65) / escala;

/**
 * Por dónde pasa cada frontera. Se ven igual entre dos territorios del mismo dueño; las de continente,
 * algo más. Las muy cortas van más gruesas, para que se vea que por ahí se pasa.
 */
export const Lindes = memo(function Lindes({ escala }: { escala: number }) {
  const px = grosorLinde(escala);
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={LINDES.territorios} stroke="#0a1a2c" strokeOpacity="0.8" strokeWidth={4.6 * px} />
      <path d={LINDES_CORTAS.territorios} stroke="#0a1a2c" strokeWidth={9 * px} />
      <path d={LINDES.territorios} stroke="#fff" strokeWidth={1.7 * px} />
      <path d={LINDES_CORTAS.territorios} stroke="#fff" strokeWidth={5 * px} />
      <LindesContinentes escala={escala} />
    </g>
  );
});

/** Dónde acaba cada continente. También va encima del brillo, que si no lo taparía. */
export const LindesContinentes = memo(function LindesContinentes({ escala }: { escala: number }) {
  const px = grosorLinde(escala);
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={LINDES.continentes} stroke="#0a1a2c" strokeOpacity="0.8" strokeWidth={7.4 * px} />
      <path d={LINDES_CORTAS.continentes} stroke="#0a1a2c" strokeWidth={11 * px} />
      <path d={LINDES.continentes} stroke="#ffe39a" strokeWidth={3.4 * px} />
      <path d={LINDES_CORTAS.continentes} stroke="#ffe39a" strokeWidth={6.5 * px} />
    </g>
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

const CAMINO_RUTAS = RUTAS.map(({ puntos: [a, b] }) => (a && b ? arco(a, b) : '')).join('');

export const Rutas = memo(function Rutas({ escala }: { escala: number }) {
  const px = Math.min(1, 0.35 + escala * 0.65) / escala;
  const grosor = 3.4 * px;
  const puntos = { fill: 'none', strokeLinecap: 'round', strokeDasharray: `0 ${grosor * 2.1}` } as const;
  return (
    <>
      <path d={CAMINO_RUTAS} {...puntos} stroke="#0a1a2c" strokeOpacity="0.75" strokeWidth={6 * px} />
      <path d={CAMINO_RUTAS} {...puntos} stroke="#fff" strokeWidth={grosor} />
      {/* Los dos puertos, para que se vea qué une cada ruta. */}
      <g fill="#fff" stroke="#0a1a2c" strokeWidth={1.6 * px}>
        {RUTAS.flatMap(({ puntos: extremos }) =>
          extremos.map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r={4 * px} />),
        )}
      </g>
    </>
  );
});

/** Lo que el mapa destaca mientras se da una orden. */
export interface Enfoque {
  /** Lo que se puede tocar ahora. */
  activos: ReadonlySet<TerritorioId>;
  /** Oscurece lo que no está activo ni elegido. */
  atenuar: boolean;
  origen: TerritorioId | null;
  destino: TerritorioId | null;
  /** Territorio que solo se mira: se ve claro, sin flechas. */
  mirado: TerritorioId | null;
}

const VACIO: ReadonlySet<TerritorioId> = new Set();
export const SIN_ENFOQUE: Enfoque = {
  activos: VACIO,
  atenuar: false,
  origen: null,
  destino: null,
  mirado: null,
};

export const destaca = (e: Enfoque, id: TerritorioId) =>
  e.activos.has(id) || id === e.origen || id === e.destino || id === e.mirado;

const usar = (id: TerritorioId) => <use key={id} href={`#tierra-${id}`} />;

/** Lo activo brilla y lleva contorno; lo demás se oscurece sin perder el color de su dueño. */
export function Destacados({ enfoque, escala }: { enfoque: Enfoque; escala: number }) {
  // De lejos, un trazo grueso se comería las islas.
  const px = Math.min(1, 0.25 + escala * 0.75) / escala;
  const { destino, activos, atenuar } = enfoque;
  const elegido = enfoque.origen ?? enfoque.mirado;
  const trazo = { fill: 'none', stroke: '#fff', strokeLinejoin: 'round' } as const;
  const brillan = TERRITORIO_IDS.filter((id) => activos.has(id) && id !== destino);
  return (
    <>
      {atenuar && (
        <g fill="#0a1a2c" fillOpacity="0.5">
          {TERRITORIO_IDS.filter((id) => !destaca(enfoque, id)).map(usar)}
        </g>
      )}
      <g {...trazo} className="halo" strokeOpacity="0.65" strokeWidth={15 * px}>
        {brillan.map(usar)}
      </g>
      <g {...trazo} stroke="#0a1a2c" strokeWidth={4.4 * px}>
        {brillan.map(usar)}
      </g>
      <g {...trazo} fill="#fff" fillOpacity="0.2" strokeWidth={2.8 * px}>
        {brillan.map(usar)}
      </g>
      {elegido && (
        <use
          href={`#tierra-${elegido}`}
          {...trazo}
          fill="#fff"
          fillOpacity="0.22"
          strokeWidth={3.4 * px}
        />
      )}
      {destino && (
        <use
          href={`#tierra-${destino}`}
          {...trazo}
          fill="#fff"
          fillOpacity="0.22"
          strokeWidth={3.4 * px}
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
  /** Más delgada: una de varias posibles. */
  fina?: boolean;
  /** Se curva por donde pase bajo menos números de tropas. */
  esquiva?: boolean;
}

/** Curvaturas posibles, de la preferida a la peor. */
const ARCOS = [0.42, -0.42, 0.22, -0.22] as const;
/** Más cerca que esto de su centro, la flecha queda debajo de un número de tropas. */
const RADIO_PASTILLA = 22;

const ALTO_NOMBRE = 22;
/** Si un punto de la flecha cae bajo una pastilla o bajo el nombre que lleva debajo. */
const pisa = ([x, y]: Punto, [px, py]: Punto) =>
  Math.hypot(x - px, y - Math.min(Math.max(y, py), py + ALTO_NOMBRE)) < RADIO_PASTILLA;

/** Punto de control de la curva entre dos puntos. */
const control = ([x1, y1]: Punto, [x2, y2]: Punto, arco: number): Punto => [
  (x1 + x2) / 2 - (y2 - y1) * arco,
  (y1 + y2) / 2 + (x2 - x1) * arco,
];

/** La curvatura que pasa por debajo de menos pastillas ajenas. */
function arcoLibre(origen: Punto, destino: Punto, ajenas: readonly Punto[], lado: number): number {
  const tapada = (arco: number) => {
    const [cx, cy] = control(origen, destino, arco * lado);
    const puntos = Array.from({ length: 13 }, (_, i): Punto => {
      const t = (i + 1) / 14;
      const [a, b, c] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      return [a * origen[0] + b * cx + c * destino[0], a * origen[1] + b * cy + c * destino[1]];
    });
    return ajenas.filter((ajena) => puntos.some((p) => pisa(p, ajena))).length;
  };
  return ARCOS.reduce((mejor, arco) => (tapada(arco) < tapada(mejor) ? arco : mejor));
}

/** Flecha curva del origen al destino, del mismo tamaño a cualquier escala. */
export function Flecha({ origen, destino, escala, color = '#fff', fina, esquiva }: PropsFlecha) {
  const nivel = nivelDe(escala);
  const [x1, y1] = etiquetaDe(origen, nivel).map((n) => n * escala) as [number, number];
  const [x2, y2] = etiquetaDe(destino, nivel).map((n) => n * escala) as [number, number];
  const largo = Math.max(1, Math.hypot(x2 - x1, y2 - y1));
  // Se arquea hacia el oeste, para no pasar por encima de los nombres.
  const lado = y2 >= y1 ? 1 : -1;
  const ajenas = esquiva
    ? TERRITORIO_IDS.filter((id) => id !== origen && id !== destino).map((id): Punto => {
        const [x, y] = etiquetaDe(id, nivel);
        return [x * escala, y * escala];
      })
    : [];
  const arco = lado * arcoLibre([x1, y1], [x2, y2], ajenas, lado);
  const [cx, cy] = control([x1, y1], [x2, y2], arco);
  const hacia = (x: number, y: number, dx: number, dy: number, d: number): [number, number] => {
    const l = Math.max(1, Math.hypot(dx - x, dy - y));
    return [x + ((dx - x) * d) / l, y + ((dy - y) * d) / l];
  };
  const aire = Math.min(22, largo * 0.22);
  const punta = Math.min(32, 8 + largo * 0.12) * (fina ? 0.62 : 1);
  const [ax, ay] = hacia(x1, y1, cx, cy, aire);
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
export const Zonas = memo(function Zonas({
  alElegir,
}: {
  alElegir: (id: TerritorioId, e: MouseEvent) => void;
}) {
  return (
    <g fill="transparent" className="zonas">
      {TERRITORIO_IDS.map((id) => (
        <use key={id} href={`#tierra-${id}`} data-territorio={id} onClick={(e) => alElegir(id, e)} />
      ))}
    </g>
  );
});

import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  estaEnJuego,
  type Terreno,
  type TerritorioId,
  type TerritorioVista,
  type VistaPartida,
} from '@fronteras/shared';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { usePantallaEstrecha } from '../ganchos';
import { colorDe, FormaSimbolo, jugadorDe } from '../jugadores';
import { NOMBRE_TERRENO, tropas } from '../textos';
import { GEOMETRIA_AMPLIA, GEOMETRIA_ESTRECHA, type Geometria } from './geometria';

/** Porciones del contorno en las que se dibuja el relieve, lejos del rótulo. */
const SITIOS = [
  [-0.32, -0.3],
  [0.3, -0.34],
  [0.36, 0.3],
  [-0.36, 0.28],
] as const;

const RELIEVE: Record<Terreno, string> = {
  montana: 'M-9 5 0-9 9 5M0-9 2-2-1 5M4-3 6 5',
  bosque: 'M-6 1a4 4.5 0 1 1 8 0 4 4.5 0 1 1-8 0M-2 5v4M3 4a3.2 3.6 0 1 1 6.4 0A3.2 3.6 0 1 1 3 4M6.200 7.500v3',
  costa: 'M-9-2q3-4 6 0t6 0 6 0M-6 4q3-4 6 0t6 0',
  llanura: 'M-6 0h5M2 3h5M-2-4h4',
};
const TINTA_RELIEVE: Record<Terreno, string> = {
  montana: '#6b4a2b',
  bosque: '#2f6044',
  costa: '#2c6a7d',
  llanura: '#7d7350',
};

export function Agua({ g }: { g: Geometria }) {
  const u = g.ancho / 100;
  return (
    <g aria-hidden="true">
      <rect width={g.ancho} height={g.alto} fill="var(--color-agua)" />
      {[5.2, 3.6, 2, 0.9].map((grosor, i) => (
        <path
          key={grosor}
          d={g.costa}
          fill="none"
          stroke={i % 2 ? 'var(--color-agua)' : 'var(--color-agua-2)'}
          strokeWidth={grosor * u}
          strokeLinejoin="round"
        />
      ))}
      <path d={g.costa} fill="var(--color-tierra)" />
    </g>
  );
}

/** Marco graduado, como el de una hoja cartográfica. */
function Marco({ g, grosor }: { g: Geometria; grosor: number }) {
  const tramo = g.ancho / 24;
  const w = g.ancho - grosor;
  const h = g.alto - grosor;
  const borde = `M${grosor / 2} ${grosor / 2}h${w}v${h}h${-w}Z`;
  return (
    <g fill="none" aria-hidden="true" pointerEvents="none">
      <path d={borde} stroke="var(--color-tinta)" strokeWidth={grosor} />
      <path d={borde} stroke="var(--color-papel)" strokeWidth={grosor - 1.6} />
      <path
        d={borde}
        stroke="var(--color-tinta)"
        strokeWidth={grosor - 1.6}
        strokeDasharray={`${tramo} ${tramo}`}
      />
    </g>
  );
}

const estrella = 'M0-6 1.500-1.900 5.700-1.900 2.300.700 3.500 4.900 0 2.300-3.500 4.900-2.300.700-5.700-1.900-1.500-1.900Z';

export interface PropsMapa {
  vista: VistaPartida;
  seleccion?: TerritorioId | null;
  /** Territorios que se pueden elegir como destino de la orden en curso. */
  destinos?: ReadonlySet<TerritorioId>;
  destino?: TerritorioId | null;
  /** Sin esto el mapa es solo una ilustración con texto alternativo. */
  alElegir?: (id: TerritorioId) => void;
}

const SIN_DESTINOS: ReadonlySet<TerritorioId> = new Set();

export function Mapa({
  vista,
  seleccion = null,
  destinos = SIN_DESTINOS,
  destino = null,
  alElegir,
}: PropsMapa) {
  const estrecha = usePantallaEstrecha();
  const g = estrecha ? GEOMETRIA_ESTRECHA : GEOMETRIA_AMPLIA;
  const idBase = useId().replace(/[^\w-]/g, '');
  const nodos = useRef(new Map<TerritorioId, SVGGElement>());
  const [entrada, setEntrada] = useState<TerritorioId>(
    () => seleccion ?? jugadorDe(vista, vista.yo)?.capital ?? 'no-a',
  );

  const alPulsarTecla = (evento: KeyboardEvent, id: TerritorioId) => {
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      alElegir?.(id);
      return;
    }
    const paso = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      evento.key
    ];
    if (!paso) return;
    evento.preventDefault();
    const { columna, fila } = MAPA[id];
    const vecino = TERRITORIO_IDS.find(
      (t) => MAPA[t].columna === columna + paso[0]! && MAPA[t].fila === fila + paso[1]!,
    );
    if (vecino) nodos.current.get(vecino)?.focus();
  };

  const dueno = (id: TerritorioId | null) => (id ? vista.territorios[id].dueno : null);
  const enJuego = (id: TerritorioId) => estaEnJuego(vista.jugadores.length, id);
  const cerrados = TERRITORIO_IDS.filter((id) => !enJuego(id));
  const grosorBanda = estrecha ? 9 : 17;

  return (
    <svg
      viewBox={`0 0 ${g.ancho} ${g.alto}`}
      className="mapa"
      role={alElegir ? 'group' : 'img'}
      aria-label={
        alElegir
          ? 'Mapa. Muévete con las flechas y elige un territorio con Intro.'
          : 'Mapa del final de la partida'
      }
    >
      <Agua g={g} />
      <defs>
        {TERRITORIO_IDS.map((id) => (
          <clipPath key={id} id={`${idBase}-${id}`}>
            <path d={g.contornos[id]} />
          </clipPath>
        ))}
      </defs>

      <g aria-hidden="true">
        {TERRITORIO_IDS.map((id) => {
          const jugador = dueno(id) && jugadorDe(vista, dueno(id)!);
          const [x, y] = g.centros[id];
          const { terreno } = MAPA[id];
          const mio = jugador && jugador.id === vista.yo;
          return (
            <g key={id} clipPath={`url(#${idBase}-${id})`}>
              {jugador && (
                <>
                  <path
                    d={g.contornos[id]}
                    fill={colorDe(jugador.asiento)}
                    fillOpacity={mio ? 0.5 : 0.24}
                  />
                  <path
                    d={g.contornos[id]}
                    fill="none"
                    stroke={colorDe(jugador.asiento)}
                    strokeWidth={mio ? grosorBanda * 1.25 : grosorBanda}
                    strokeOpacity={mio ? 1 : 0.62}
                  />
                </>
              )}
              {SITIOS.map(([dx, dy], i) => (
                <path
                  key={i}
                  d={RELIEVE[terreno]}
                  transform={`translate(${x + dx * (g.ancho / 6.6)} ${y + dy * (g.alto / 4.6)}) scale(${estrecha ? 0.62 : 1.15})`}
                  fill="none"
                  stroke={TINTA_RELIEVE[terreno]}
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={terreno === 'llanura' ? 0.6 : 0.85}
                />
              ))}
            </g>
          );
        })}
      </g>

      {/* Entre dos dueños distintos, la línea de frontera; dentro de un mismo dominio, un punteado. */}
      <g fill="none" stroke="var(--color-tinta)" strokeLinejoin="round" aria-hidden="true">
        {g.lados.map(({ camino, territorios: [a, b] }) => {
          const costa = b === null;
          const frontera = !costa && (dueno(a) !== dueno(b) || enJuego(a) !== enJuego(b));
          return (
            <path
              key={camino}
              d={camino}
              strokeWidth={(costa ? 1.6 : frontera ? 2.6 : 1) * (estrecha ? 0.75 : 1)}
              strokeDasharray={costa ? undefined : frontera ? '9 3 2 3' : '1.5 3'}
              strokeOpacity={costa || frontera ? 1 : 0.75}
            />
          );
        })}
      </g>

      <g fill="none" strokeLinecap="round" aria-hidden="true">
        {g.caminos.map(({ entre: [a, b], camino }) => {
          if (!enJuego(a) || !enJuego(b)) return null;
          const otro = a === seleccion ? b : b === seleccion ? a : null;
          const activo = otro !== null && destinos.has(otro);
          const elegido = activo && otro === destino;
          const escala = estrecha ? 0.6 : 1;
          return (
            <g key={camino}>
              <path d={camino} stroke="var(--color-tinta)" strokeWidth={4 * escala} opacity="0.7" />
              <path d={camino} stroke="var(--color-papel)" strokeWidth={2.2 * escala} />
              {activo && (
                <path
                  d={camino}
                  stroke="var(--color-magenta)"
                  strokeWidth={(elegido ? 7 : 4) * escala}
                  strokeDasharray={elegido ? undefined : `${7 * escala} ${7 * escala}`}
                />
              )}
            </g>
          );
        })}
      </g>

      {cerrados.length > 0 && <FueraDeJuego g={g} ids={cerrados} estrecha={estrecha} />}
      {TERRITORIO_IDS.filter(enJuego).map((id) => (
        <Territorio
          key={id}
          id={id}
          g={g}
          estrecha={estrecha}
          vista={vista}
          seleccionado={id === seleccion}
          posibleDestino={destinos.has(id)}
          elegidoComoDestino={id === destino}
          interactivo={
            alElegir
              ? {
                  tabIndex: id === entrada ? 0 : -1,
                  onFocus: () => setEntrada(id),
                  onClick: () => alElegir(id),
                  onKeyDown: (e: KeyboardEvent) => alPulsarTecla(e, id),
                  ref: (nodo: SVGGElement | null) => {
                    if (nodo) nodos.current.set(id, nodo);
                    else nodos.current.delete(id);
                  },
                }
              : null
          }
        />
      ))}
      <Marco g={g} grosor={estrecha ? 5 : 10} />
    </svg>
  );
}

/** Territorios que no se usan en esta partida: apagados, sin datos y sin poder elegirlos. */
function FueraDeJuego(p: { g: Geometria; ids: readonly TerritorioId[]; estrecha: boolean }) {
  const { g, ids, estrecha } = p;
  const media = (eje: 0 | 1) => ids.reduce((suma, id) => suma + g.centros[id][eje], 0) / ids.length;
  return (
    <g>
      {ids.map((id) => (
        <path key={id} d={g.contornos[id]} fill="var(--color-linea)" fillOpacity="0.85" />
      ))}
      <text x={media(0)} y={media(1)} fontSize={estrecha ? 15 : 28} className="rotulo">
        Fuera de juego
      </text>
    </g>
  );
}

function describir(t: TerritorioVista, vista: VistaPartida, posibleDestino: boolean): string {
  const jugador = t.dueno ? jugadorDe(vista, t.dueno) : null;
  const dueno = !jugador ? 'neutral' : jugador.id === vista.yo ? 'tuyo' : `de ${jugador.apodo}`;
  return [
    MAPA[t.id].nombre,
    dueno,
    jugador?.capital === t.id ? 'capital' : null,
    NOMBRE_TERRENO[MAPA[t.id].terreno].toLowerCase(),
    tropas(t.tropas),
    `población ${t.poblacion}`,
    `guarnición necesaria ${t.guarnicion}`,
    t.fortificacion ? `fortificación ${t.fortificacion}` : null,
    jugador && !t.conSuministro ? 'sin suministro' : null,
    posibleDestino ? 'destino posible' : null,
  ]
    .filter(Boolean)
    .join(', ');
}

interface PropsTerritorio {
  id: TerritorioId;
  g: Geometria;
  estrecha: boolean;
  vista: VistaPartida;
  seleccionado: boolean;
  posibleDestino: boolean;
  elegidoComoDestino: boolean;
  interactivo: React.SVGProps<SVGGElement> | null;
}

function Territorio(p: PropsTerritorio) {
  const { id, g, estrecha, vista } = p;
  const t = vista.territorios[id];
  const jugador = t.dueno ? jugadorDe(vista, t.dueno) : null;
  const [x, y] = g.centros[id];
  const palabras = MAPA[id].nombre.split(' ');
  const lineas = estrecha ? palabras : [MAPA[id].nombre];
  const alto = estrecha ? 21 : 32;
  const ancho = (jugador ? alto * 0.85 : alto * 0.35) + String(t.tropas).length * alto * 0.42 + alto * 0.45;
  const cy = y - (estrecha ? 9 : 14);
  const letra = estrecha ? 10.5 : 17;
  const problemas = jugador && (!t.conSuministro || t.tropas < t.guarnicion);
  const resaltado = p.seleccionado || p.elegidoComoDestino || p.posibleDestino;

  return (
    <g
      {...p.interactivo}
      {...(p.interactivo && {
        className: 'territorio',
        role: 'button',
        'aria-pressed': p.seleccionado,
        'aria-label': describir(t, vista, p.posibleDestino),
        'data-territorio': id,
      })}
    >
      <path d={g.contornos[id]} className="realce" fill="transparent" />
      <path
        d={g.contornos[id]}
        className="foco"
        fill="none"
        stroke="var(--color-tinta)"
        strokeWidth={estrecha ? 8 : 13}
        strokeLinejoin="round"
      />
      {resaltado && (
        <>
          <path
            d={g.contornos[id]}
            fill="none"
            stroke="var(--color-papel)"
            strokeWidth={estrecha ? 5 : 8}
            strokeLinejoin="round"
          />
          <path
            d={g.contornos[id]}
            fill={p.elegidoComoDestino ? 'var(--color-magenta)' : 'none'}
            fillOpacity="0.2"
            stroke="var(--color-magenta)"
            strokeWidth={estrecha ? 2.5 : 4}
            strokeLinejoin="round"
            strokeDasharray={p.seleccionado || p.elegidoComoDestino ? undefined : '8 5'}
          />
        </>
      )}

      <g transform={`translate(${x} ${cy})`}>
        <rect
          x={-ancho / 2}
          y={-alto / 2}
          width={ancho}
          height={alto}
          rx={alto * 0.14}
          fill={t.tropas > 0 && t.agotadas === t.tropas ? 'var(--color-linea)' : 'var(--color-papel)'}
          stroke="var(--color-tinta)"
          strokeWidth={estrecha ? 1.2 : 1.8}
        />
        {jugador && (
          <g
            transform={`translate(${-ancho / 2 + alto * 0.2} ${-alto * 0.32}) scale(${(alto * 0.64) / 16})`}
          >
            <FormaSimbolo asiento={jugador.asiento} />
          </g>
        )}
        <text
          x={jugador ? alto * 0.38 : 0}
          y={alto * 0.27}
          fontSize={alto * 0.8}
          fontWeight="900"
        >
          {t.tropas}
        </text>
        {jugador?.capital === id && (
          <path
            d={estrella}
            transform={`translate(0 ${-alto / 2 - (estrecha ? 5 : 8)}) scale(${estrecha ? 0.95 : 1.6})`}
            fill="var(--color-tinta)"
            stroke="var(--color-papel)"
            strokeWidth="2.4"
            paintOrder="stroke"
          />
        )}
        {Array.from({ length: Math.min(t.fortificacion, BALANCE.fortificar.nivelMaximo) }, (_, i) => (
          <path
            key={i}
            d="M0 0V-7H2V-5H4V-7H6V-5H8V-7H10V0Z"
            transform={`translate(${-ancho / 2 + i * (estrecha ? 8 : 13)} ${-alto / 2}) scale(${estrecha ? 0.7 : 1.1})`}
            fill="var(--color-tinta)"
          />
        ))}
        {problemas && (
          <g transform={`translate(${ancho / 2} ${-alto / 2}) scale(${estrecha ? 0.72 : 1.1})`}>
            <circle r="8" fill="var(--color-magenta)" stroke="var(--color-papel)" strokeWidth="1.5" />
            <path d="M0-4.500V1M0 3.500V4" stroke="var(--color-papel)" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        )}
      </g>
      {lineas.map((linea, i) => (
        <text
          key={linea}
          x={x}
          y={cy + alto / 2 + letra * (0.95 + i * 0.95)}
          fontSize={letra}
          className="rotulo"
        >
          {linea}
        </text>
      ))}
      {!estrecha && (
        <text x={x} y={cy + alto / 2 + letra * 2} fontSize="14" className="rotulo dato">
          guarnición {t.guarnicion}
        </text>
      )}
    </g>
  );
}

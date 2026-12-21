import {
  MAPA,
  TERRITORIO_IDS,
  type JugadorId,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
} from 'react';
import { usePantallaEstrecha } from '../ganchos';
import { colorDe, jugadorDe, Simbolo, sobreColorDe } from '../jugadores';
import { plural, tropas } from '../textos';
import {
  encuadrar,
  margenCapa,
  useCamara,
  verMundo,
  type ControlMapa,
  type Zona,
} from './camara';
import {
  Definiciones,
  Duenos,
  Flecha,
  Fondo,
  Rutas,
  Seleccion,
  Zonas,
  type Resaltado,
} from './Capas';
import { cargarPaises, etiquetaDe, TERRITORIOS, type Paises, type Punto } from './datos';
import { useFondo } from './fondos';
import { colocarPaises, nombresQueCaben } from './rotulos';

/** Desde esta escala se ven los países y los rótulos pasan a una línea. */
const ESCALA_CERCA = 1.9;
/** Por debajo solo caben los números. */
const ESCALA_LEJOS = 0.6;
const PASO_ZOOM = 1.6;
const PASO_TECLADO = 90;

/** Algo que acaba de hacer otro jugador y se señala en el mapa. */
export interface Jugada {
  jugadorId: JugadorId;
  origen: TerritorioId | null;
  destino: TerritorioId;
}

const NINGUNO: Resaltado = { origen: null, destino: null, posibles: new Set() };

interface Props {
  vista: VistaPartida;
  /** Sin él, el mapa solo se mira. */
  alElegir?: (id: TerritorioId) => void;
  seleccion?: TerritorioId | null;
  resaltado?: Resaltado;
  jugada?: Jugada | null;
  /** Píxeles que tapan las barras. */
  arriba?: number;
  abajo?: number;
  control?: Ref<ControlMapa>;
}

/** En una pantalla estrecha se empieza sobre los territorios propios. */
function encuadrePropio(ids: readonly TerritorioId[]) {
  return (zona: Zona) => {
    const puntos = ids.map((id) => TERRITORIOS[id].etiqueta);
    const xs = puntos.map((p) => p[0]);
    const ys = puntos.map((p) => p[1]);
    return encuadrar(
      {
        x1: Math.min(...xs) - 50,
        x2: Math.max(...xs) + 50,
        y1: Math.min(...ys) - 45,
        y2: Math.max(...ys) + 55,
      },
      zona,
      0,
      1.6,
    );
  };
}

export function Mapamundi(props: Props) {
  const { vista, alElegir, seleccion = null, resaltado = NINGUNO, jugada = null } = props;
  const { arriba = 0, abajo = 0 } = props;
  const marco = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const imagen = useFondo('dia');
  const estrecha = usePantallaEstrecha();

  const propios = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).join();
  const encuadreInicial = useMemo(
    () =>
      estrecha && alElegir && propios
        ? encuadrePropio(propios.split(',') as TerritorioId[])
        : verMundo,
    // Solo cuenta lo que se tiene al abrir la partida: ganar terreno no mueve el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estrecha, alElegir === undefined, propios === ''],
  );
  const { fija, zona, enMundo, gestos, control } = useCamara(marco, capa, {
    arriba,
    abajo,
    encuadreInicial,
  });
  useEffect(() => {
    const { control: ref } = props;
    if (typeof ref === 'function') ref(control);
    else if (ref) ref.current = control;
  });

  const cerca = fija.s >= ESCALA_CERCA;
  const nivel = cerca ? 'cerca' : fija.s < ESCALA_LEJOS ? 'lejos' : 'medio';
  const [paises, setPaises] = useState<Paises | null>(null);
  useEffect(() => {
    if (!cerca || paises) return;
    let vigente = true;
    cargarPaises().then(
      (p) => vigente && setPaises(p),
      () => {
        // Sin los países se sigue pudiendo jugar; se vuelve a pedir en el próximo acercamiento.
      },
    );
    return () => {
      vigente = false;
    };
  }, [cerca, paises]);
  const nombres = useMemo(
    () => (cerca && paises ? colocarPaises(paises.nombres, fija.s) : []),
    [cerca, paises, fija.s],
  );

  const conNombre = useMemo(() => {
    const mios = propios.split(',');
    const primeroLosMios = [...TERRITORIO_IDS].sort(
      (a, b) => Number(mios.includes(b)) - Number(mios.includes(a)),
    );
    return nombresQueCaben(primeroLosMios, fija.s);
  }, [propios, fija.s]);

  // Las zonas del mapa no se redibujan cada vez que cambia la función.
  const elegirRef = useRef(alElegir);
  useEffect(() => {
    elegirRef.current = alElegir;
  });
  const elegir = useCallback((id: TerritorioId) => elegirRef.current?.(id), []);

  const alPulsarTecla = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') control.acercar(PASO_ZOOM);
    else if (e.key === '-') control.acercar(1 / PASO_ZOOM);
    else if (e.key === '0') control.verMundo();
    else if (e.key in DIRECCIONES) {
      const direccion = DIRECCIONES[e.key as keyof typeof DIRECCIONES];
      const desde = (e.target as HTMLElement).dataset.territorio as TerritorioId | undefined;
      if (e.shiftKey || !desde)
        control.desplazar(-direccion[0] * PASO_TECLADO, -direccion[1] * PASO_TECLADO);
      else {
        const siguiente = masCercano(desde, direccion);
        if (siguiente)
          marco.current
            ?.querySelector<HTMLElement>(`button[data-territorio="${siguiente}"]`)
            ?.focus({ preventScroll: true });
      }
    } else return;
    e.preventDefault();
  };

  const margen = margenCapa(zona);
  const activo = seleccion ?? jugadorDe(vista, vista.yo)?.capital ?? TERRITORIO_IDS[0];
  const autor = jugada && jugadorDe(vista, jugada.jugadorId);

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#1a3f5e]">
      <div
        ref={marco}
        role="group"
        aria-label="Mapa del mundo"
        aria-describedby={alElegir ? 'ayuda-mapa' : undefined}
        className="mapamundi"
        data-nivel={nivel}
        onKeyDown={alPulsarTecla}
        {...gestos}
      >
        <div
          ref={capa}
          className="absolute origin-top-left"
          style={{
            left: -margen.x,
            top: -margen.y,
            width: zona.ancho + 2 * margen.x,
            height: zona.alto + 2 * margen.y,
          }}
        >
          <svg width="100%" height="100%" aria-hidden="true" className="block">
            <Definiciones />
            <g
              transform={`translate(${fija.x + margen.x} ${fija.y + margen.y}) scale(${fija.s})`}
              style={{ isolation: 'isolate' }}
            >
              <Fondo imagen={imagen} />
              <Duenos vista={vista} escala={fija.s} />
              {cerca && paises && (
                <path
                  d={paises.fronteras}
                  fill="none"
                  stroke="#fff"
                  strokeOpacity="0.5"
                  strokeWidth={1.1 / fija.s}
                  strokeLinejoin="round"
                />
              )}
              <Rutas escala={fija.s} />
              <Seleccion resaltado={resaltado} escala={fija.s} />
              {jugada && autor && (
                <g key={`${jugada.origen}-${jugada.destino}`} className="surgir">
                  <Seleccion
                    escala={fija.s}
                    resaltado={{ ...NINGUNO, origen: jugada.origen ? null : jugada.destino, destino: jugada.origen ? jugada.destino : null }}
                  />
                  {jugada.origen && (
                    <Flecha
                      origen={jugada.origen}
                      destino={jugada.destino}
                      escala={fija.s}
                      color={colorDe(autor.asiento)}
                    />
                  )}
                </g>
              )}
              {resaltado.origen && resaltado.destino && (
                <Flecha origen={resaltado.origen} destino={resaltado.destino} escala={fija.s} />
              )}
              {alElegir && <Zonas alElegir={elegir} />}
            </g>
          </svg>
        </div>

        {nombres.map(({ nombre, punto }) => (
          <span key={nombre} className="pais" aria-hidden="true" style={posicion(punto)}>
            {nombre}
          </span>
        ))}
        {TERRITORIO_IDS.map((id) => (
          <Rotulo
            key={id}
            id={id}
            vista={vista}
            cerca={cerca}
            callado={!cerca && !conNombre.has(id)}
            elegido={id === seleccion}
            posible={resaltado.posibles.has(id)}
            tabulable={id === activo}
            alElegir={alElegir}
            alEnfocar={() => control.asegurar([etiquetaDe(id, cerca)])}
          />
        ))}
      </div>

      {alElegir && (
        <p id="ayuda-mapa" className="sr-only">
          Flechas para ir de un territorio a otro, Intro para elegirlo, más y menos para acercar y
          alejar, mayúsculas con flechas para desplazar el mapa y cero para ver todo el mundo.
        </p>
      )}
      {(!enMundo || encuadreInicial !== verMundo) && (
        <button
          type="button"
          className="boton absolute left-4 z-10 bg-noche sm:left-6"
          style={{ top: arriba + (estrecha ? 12 : 24) }}
          onClick={enMundo ? control.verInicio : control.verMundo}
        >
          {enMundo ? 'Ver mis territorios' : 'Ver todo el mundo'}
        </button>
      )}
      {/* El mapa del final, en un móvil, es solo una franja. */}
      {(alElegir || !estrecha) && (
        <div
          role="group"
          aria-label="Zoom del mapa"
          className="absolute right-4 z-10 grid gap-px overflow-hidden rounded-[6px] sm:right-6"
          style={{ bottom: abajo + (estrecha ? 12 : 20) }}
        >
          <BotonZoom nombre="Acercar" signo="+" alPulsar={() => control.acercar(PASO_ZOOM)} />
          <BotonZoom
            nombre="Alejar"
            signo="−"
            inactivo={enMundo}
            alPulsar={() => control.acercar(1 / PASO_ZOOM)}
          />
        </div>
      )}
    </div>
  );
}

function BotonZoom(p: { nombre: string; signo: string; inactivo?: boolean; alPulsar: () => void }) {
  return (
    <button
      type="button"
      aria-label={p.nombre}
      aria-disabled={p.inactivo}
      onClick={() => !p.inactivo && p.alPulsar()}
      className="size-11 bg-noche text-2xl leading-none font-bold hover:bg-noche-3 focus-visible:-outline-offset-4 aria-disabled:cursor-default aria-disabled:text-humo aria-disabled:hover:bg-noche"
    >
      {p.signo}
    </button>
  );
}

const DIRECCIONES = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
} as const;

/** Territorio más próximo en una dirección, según se ve en el mapa. */
export function masCercano(desde: TerritorioId, [dx, dy]: Punto): TerritorioId | null {
  const [x, y] = TERRITORIOS[desde].etiqueta;
  let mejor: TerritorioId | null = null;
  let menor = Infinity;
  for (const id of TERRITORIO_IDS) {
    const [u, v] = TERRITORIOS[id].etiqueta;
    const avance = (u - x) * dx + (v - y) * dy;
    const desvio = Math.abs((u - x) * dy) + Math.abs((v - y) * dx);
    if (id === desde || avance <= 0 || desvio > avance * 1.5) continue;
    const distancia = avance + desvio * 1.6;
    if (distancia < menor) {
      menor = distancia;
      mejor = id;
    }
  }
  return mejor;
}

const posicion = ([x, y]: Punto) => ({ '--px': x, '--py': y }) as CSSProperties;

interface PropsRotulo {
  id: TerritorioId;
  vista: VistaPartida;
  cerca: boolean;
  /** Su nombre no cabe: solo se enseña al elegirlo. */
  callado: boolean;
  elegido: boolean;
  posible: boolean;
  tabulable: boolean;
  alElegir?: (id: TerritorioId) => void;
  alEnfocar: () => void;
}

/** Tropas y nombre. Es también el botón con el que se elige el territorio. */
function Rotulo(p: PropsRotulo) {
  const { id, vista, cerca } = p;
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const capital = dueno?.capital === id;
  const { nombre } = MAPA[id];
  const color: CSSProperties = dueno
    ? { background: colorDe(dueno.asiento), color: sobreColorDe(dueno.asiento) }
    : {};
  const contenido = (
    <>
      {capital && (
        <svg viewBox="0 0 26 16" className="corona" aria-hidden="true">
          <path
            d="M2 3.5l5.5 4.5L13 1.5l5.5 6.5L24 3.5 22 14H4Z"
            fill="#fff"
            stroke="#0a1a2c"
            strokeWidth="2.4"
            strokeLinejoin="round"
            paintOrder="stroke"
          />
        </svg>
      )}
      <span className="pastilla" style={color}>
        {dueno && <Simbolo asiento={dueno.asiento} tamano={12} plano />}
        {t.tropas}
      </span>
      <span className="nombre">
        {cerca
          ? nombre
          : TERRITORIOS[id].lineas.map((linea) => (
              <span key={linea} className="block">
                {linea}
              </span>
            ))}
      </span>
    </>
  );
  const comun = {
    className: 'rotulo',
    'data-elegido': p.elegido || undefined,
    'data-callado': p.callado || undefined,
    style: posicion(etiquetaDe(id, cerca)),
  };
  if (!p.alElegir)
    return (
      <span {...comun} aria-hidden="true">
        {contenido}
      </span>
    );
  const descripcion = [
    nombre,
    !dueno ? 'neutral' : dueno.id === vista.yo ? 'tuyo' : `de ${dueno.apodo}`,
    capital && 'capital',
    tropas(t.tropas),
    t.agotadas > 0 && plural(t.agotadas, 'agotada', 'agotadas'),
    p.posible && 'destino posible',
  ];
  return (
    <button
      type="button"
      {...comun}
      data-territorio={id}
      aria-label={descripcion.filter(Boolean).join(', ')}
      aria-pressed={p.elegido}
      tabIndex={p.tabulable ? 0 : -1}
      onClick={() => p.alElegir?.(id)}
      onFocus={(e) => e.target.matches(':focus-visible') && p.alEnfocar()}
    >
      {contenido}
    </button>
  );
}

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
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useAlto, usePantallaBaja, usePantallaEstrecha } from '../ganchos';
import { colorDe, jugadorDe, Simbolo, sobreColorDe } from '../jugadores';
import { IconoAviso, IconoCapital, IconoMiZona, IconoMundo } from '../partida/Iconos';
import { plural, tropas } from '../textos';
import {
  contorno,
  encuadrar,
  ESCALA_PROPIA,
  margenCapa,
  useCamara,
  verMundo,
  type ControlMapa,
  type Margen,
  type Zona,
} from './camara';
import {
  Definiciones,
  destaca,
  Destacados,
  Duenos,
  Flecha,
  Fondo,
  Rutas,
  SIN_ENFOQUE,
  Zonas,
  type Enfoque,
  type EtiquetaMapa,
} from './Capas';
import { cargarPaises, etiquetaDe, TERRITORIOS, type Paises, type Punto } from './datos';
import { useFondo } from './fondos';
import {
  ALTO_ETIQUETA,
  anchoEtiqueta,
  cajaDe,
  colocarAviso,
  colocarEtiquetas,
  enganche,
  type Escena,
  type Peticion,
} from './etiquetas';
import { cajasDe, chocan, colocarPaises, nombresQueCaben, type Caja } from './rotulos';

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

/** Qué ha pasado en un territorio. Se enseña a su lado. */
export interface ResultadoMapa {
  territorio: TerritorioId;
  titulo: string;
  texto: string;
  bueno: boolean;
}

/** Detalles de los territorios que dependen del momento del turno. */
export interface Notas {
  etiquetas?: ReadonlyMap<TerritorioId, EtiquetaMapa>;
  /** Territorios con problemas y cuáles son. */
  alertas?: ReadonlyMap<TerritorioId, string>;
  /** Explicación junto a lo que hay que tocar. */
  aviso?: { objetivo?: string; titulo: string; texto: string; alCerrar: () => void };
  /** Qué significa que un territorio esté activo, para quien no ve el brillo. */
  activo?: string;
}

const SIN_NOTAS: Notas = {};
const NINGUNO: ReadonlySet<TerritorioId> = new Set();
const AVISO = { ancho: 284, alto: 116 };
/** Lo que crece el aviso que dice también cómo se gana. */
const ALTO_OBJETIVO = 40;
/** En un móvil en horizontal, con el botón al lado. */
const AVISO_BAJO = { ancho: 400, alto: 66 };
const ANCHO_RESULTADO = 250;
const ANCHO_TARJETA = 336;
/** Hasta que se mide. */
const ALTO_TARJETA = 230;
/** La propuesta recibida, con el aire que la separa del borde. */
const PROPUESTA = { ancho: 400, alto: 200 };
const cajaResultado = ({ titulo }: ResultadoMapa) => ({
  ancho: ANCHO_RESULTADO,
  alto: 44 + 22 * Math.ceil((titulo.length * 9.4) / (ANCHO_RESULTADO - 24)),
});

interface Props {
  vista: VistaPartida;
  /** Sin él, el mapa solo se mira. */
  alElegir?: (id: TerritorioId) => void;
  seleccion?: TerritorioId | null;
  enfoque?: Enfoque;
  notas?: Notas;
  resultado?: ResultadoMapa | null;
  jugada?: Jugada | null;
  /** Órdenes para un territorio, que se ponen a su lado. */
  tarjeta?: { id: TerritorioId; contenido: ReactNode } | null;
  /** Píxeles que tapan las barras. */
  arriba?: number;
  abajo?: number;
  /** Alto de lo que flota pegado a la barra de arriba, además de ella. */
  sobre?: number;
  /** Hay una propuesta de pacto en la esquina de arriba a la derecha. */
  conPropuesta?: boolean;
  control?: Ref<ControlMapa>;
}

/** En una pantalla estrecha se empieza sobre los territorios propios y los que se pueden tocar. */
const encuadrePropio = (ids: readonly TerritorioId[], margen: Margen) => (zona: Zona) =>
  encuadrar(contorno(ids.map((id) => TERRITORIOS[id].etiqueta)), zona, margen, ESCALA_PROPIA);

/** En un móvil, franja de botones que flotan sobre la barra de abajo, con su aire. */
const FRANJA = 56;
/** En un móvil en vertical, el aviso va encima de esa franja, a todo lo ancho. */
const ALTO_AVISO_MOVIL = 112;
/** Lo que más puede flotar sobre el mapa de un móvil: el resumen, una propuesta y el aviso. */
const AIRE_VERTICAL = { arriba: 132, abajo: FRANJA + ALTO_AVISO_MOVIL };
const AIRE_HORIZONTAL = { arriba: 0, abajo: FRANJA };
/** Lo que necesitan alrededor de su centro la pastilla de un territorio y su nombre. */
const AIRE_ROTULO = { x: 56, arriba: 48, abajo: 46 };

export function Mapamundi(props: Props) {
  const { vista, alElegir, seleccion = null, enfoque = SIN_ENFOQUE, jugada = null } = props;
  const { arriba = 0, abajo = 0, sobre = 0, notas = SIN_NOTAS, resultado = null } = props;
  const { tarjeta = null, conPropuesta = false } = props;
  const marco = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const imagen = useFondo('dia');
  const estrecha = usePantallaEstrecha();
  const baja = usePantallaBaja();

  const propios = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).join();
  const avisando = notas.aviso !== undefined && !resultado;
  /** El aviso ocupa el pie del mapa en vez de ponerse junto a un territorio. */
  const avisoAbajo = estrecha && !baja;
  const margen = useMemo<Margen>(
    () =>
      estrecha
        ? {
            x: AIRE_ROTULO.x,
            // En horizontal, lo que flota arriba se va al primer toque: no hay alto que darle.
            arriba: AIRE_ROTULO.arriba + (baja ? 0 : sobre),
            abajo:
              FRANJA +
              // En un móvil en horizontal no hay alto para dejar libre también el nombre.
              (baja ? 18 : AIRE_ROTULO.abajo) +
              (avisoAbajo && avisando ? ALTO_AVISO_MOVIL : 0),
          }
        : { x: 56, arriba: 56, abajo: 56 },
    [estrecha, baja, sobre, avisoAbajo, avisando],
  );
  const encuadreInicial = useMemo(
    () =>
      estrecha && alElegir && propios
        ? encuadrePropio([...(propios.split(',') as TerritorioId[]), ...enfoque.activos], margen)
        : verMundo,
    // Solo cuenta lo que se tiene al abrir la partida: ganar terreno no mueve el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estrecha, alElegir === undefined, propios === '', margen],
  );
  const { fija, zona, enMundo, gestos, control, enHueco, proyectar } = useCamara(marco, capa, {
    arriba,
    abajo,
    margen,
    aire: !estrecha || !alElegir ? undefined : baja ? AIRE_HORIZONTAL : AIRE_VERTICAL,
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

  const enPantalla = useCallback(
    (id: TerritorioId): Punto => {
      const [x, y] = etiquetaDe(id, cerca);
      return [x * fija.s + fija.x, y * fija.s + fija.y];
    },
    [cerca, fija],
  );
  const { etiquetas } = notas;
  const { activos } = enfoque;
  const avisoJunto = avisando && !avisoAbajo;
  const colocando = resultado !== null || !!etiquetas?.size || avisoJunto || tarjeta !== null;
  const escena = useMemo<Escena | null>(() => {
    if (!colocando) return null;
    const cajas = TERRITORIO_IDS.map((id) => {
      const { tropas: n, dueno } = vista.territorios[id];
      const capital = jugadorDe(vista, dueno)?.capital === id;
      const cajas = cajasDe(id, nivel, enPantalla(id), String(n).length, capital);
      return [id, cajas] as const;
    });
    const { ancho, alto } = zona;
    const lado = estrecha ? 16 : 24;
    const mitad = ancho / 2;
    const suelo = alto - abajo - (estrecha ? 12 : 20);
    return {
      pastillas: new Map(cajas.map(([id, c]) => [id, c.pastilla])),
      nombres: new Map(
        cajas.flatMap(([id, { nombre }]) =>
          nombre && (cerca || conNombre.has(id)) ? [[id, nombre] as const] : [],
        ),
      ),
      botones: [
        ...(estrecha
          ? [
              { x1: 0, x2: 112, y1: suelo - 44, y2: suelo },
              { x1: ancho - lado - 145, x2: ancho, y1: suelo - 44, y2: suelo },
            ]
          : [
              { x1: 0, x2: 510, y1: suelo - 44, y2: suelo },
              { x1: ancho - lado - 44, x2: ancho - lado, y1: suelo - 89, y2: suelo },
              { x1: 0, x2: lado + 180, y1: arriba, y2: arriba + 72 },
            ]),
        ...(sobre ? [{ x1: mitad - 290, x2: mitad + 290, y1: arriba, y2: arriba + sobre }] : []),
      ],
      marco: { x1: 6, x2: ancho - 6, y1: arriba + 6, y2: alto - abajo - 6 },
    };
  }, [colocando, vista, nivel, enPantalla, zona, estrecha, abajo, arriba, sobre, cerca, conNombre]);
  const { sitios, tapados, ocupado } = useMemo(() => {
    const peticiones: Peticion[] = resultado
      ? [{ id: resultado.territorio, ...cajaResultado(resultado) }]
      : [...(etiquetas ?? [])]
          // La de un territorio que no se ve parecería de otro.
          .filter(([id]) => escena && chocan(escena.pastillas.get(id)!, escena.marco))
          .map(([id, { texto }]) => ({ id, ancho: anchoEtiqueta(texto), alto: ALTO_ETIQUETA }));
    if (!peticiones.length || !escena) return { sitios: null, tapados: NINGUNO, ocupado: [] };
    const nombres = [...escena.nombres];
    const puestas = colocarEtiquetas(peticiones, {
      ...escena,
      nombres: new Map(
        nombres.filter(
          ([id]) => destaca(enfoque, id) || etiquetas?.has(id) || id === resultado?.territorio,
        ),
      ),
    });
    const ocupado: Caja[] = peticiones.map((p) => cajaDe(p, puestas.get(p.id)!));
    return {
      // Respecto al centro de la pastilla, para que acompañe al mapa mientras se arrastra.
      sitios: new Map(
        [...puestas].map(([id, [x, y]]) => {
          const [cx, cy] = enPantalla(id);
          return [id, [x - cx, y - cy] as Punto];
        }),
      ),
      tapados: new Set(
        nombres.filter(([, n]) => ocupado.some((o) => chocan(o, n))).map(([id]) => id),
      ),
      ocupado,
    };
  }, [resultado, etiquetas, enfoque, escena, enPantalla]);
  const conObjetivo = notas.aviso?.objetivo !== undefined;
  const cajaAviso = useMemo(() => {
    const { ancho, alto } = zona.alto <= 500 ? AVISO_BAJO : AVISO;
    return { ancho, alto: alto + (conObjetivo ? ALTO_OBJETIVO : 16) };
  }, [zona.alto, conObjetivo]);
  const sitioAviso = useMemo(() => {
    // Sin nada que conquistar, se señala uno propio.
    const cerca = activos.size ? [...activos] : (propios.split(',') as TerritorioId[]);
    const sitio = avisoJunto && escena ? colocarAviso(cajaAviso, cerca, escena) : null;
    if (!sitio) return null;
    const [cx, cy] = enPantalla(sitio.id);
    return { id: sitio.id, sitio: [sitio.centro[0] - cx, sitio.centro[1] - cy] as Punto };
  }, [avisoJunto, escena, activos, propios, cajaAviso, enPantalla]);

  const cajaTarjeta = useRef<HTMLDivElement>(null);
  const altoTarjeta = useAlto(cajaTarjeta, ALTO_TARJETA, tarjeta !== null);
  const tarjetaDe = tarjeta?.id ?? null;
  const sitioTarjeta = useMemo(() => {
    if (!tarjetaDe || !escena) return null;
    // Lo que interviene en la orden no se tapa.
    const evitar = TERRITORIO_IDS.filter((id) => destaca(enfoque, id));
    const caja = { ancho: ANCHO_TARJETA, alto: altoTarjeta };
    const botones = [...escena.botones, ...ocupado];
    const { x2, y1 } = escena.marco;
    if (conPropuesta) botones.push({ x1: x2 - PROPUESTA.ancho, x2, y1, y2: y1 + PROPUESTA.alto });
    const sitio = colocarAviso(caja, [tarjetaDe], { ...escena, botones }, evitar);
    if (!sitio) return null;
    const [cx, cy] = enPantalla(tarjetaDe);
    return [sitio.centro[0] - cx, sitio.centro[1] - cy] as Punto;
  }, [tarjetaDe, escena, ocupado, conPropuesta, enfoque, altoTarjeta, enPantalla]);

  // Las zonas del mapa no se redibujan cada vez que cambia la función.
  const elegirRef = useRef(alElegir);
  useEffect(() => {
    elegirRef.current = alElegir;
  });
  const elegir = useCallback(
    (id: TerritorioId, e: MouseEvent) =>
      elegirRef.current?.(
        // Con el teclado no hay punto que valga: es el que tiene el foco.
        e.detail ? masJunto(enHueco(e), (otro) => proyectar(etiquetaDe(otro, cerca))) ?? id : id,
      ),
    [cerca, enHueco, proyectar],
  );

  const alPulsarTecla = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element).closest('.tarjeta')) return;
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

  const sobrante = margenCapa(zona);
  const capital = jugadorDe(vista, vista.yo)?.capital;
  const { origen, destino } = enfoque;
  // El tabulador entra en el mapa por algo que se pueda tocar.
  const entrada =
    seleccion ??
    (capital && (activos.has(capital) || !activos.size) ? capital : [...activos][0]) ??
    TERRITORIO_IDS[0];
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
            left: -sobrante.x,
            top: -sobrante.y,
            width: zona.ancho + 2 * sobrante.x,
            height: zona.alto + 2 * sobrante.y,
          }}
        >
          <svg width="100%" height="100%" aria-hidden="true" className="block">
            <Definiciones />
            <g
              transform={`translate(${fija.x + sobrante.x} ${fija.y + sobrante.y}) scale(${fija.s})`}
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
              <Destacados enfoque={enfoque} escala={fija.s} />
              {jugada && autor && (
                <g key={`${jugada.origen}-${jugada.destino}`} className="surgir">
                  <Destacados
                    escala={fija.s}
                    enfoque={{
                      ...SIN_ENFOQUE,
                      origen: jugada.origen,
                      mirado: jugada.origen ? null : jugada.destino,
                      destino: jugada.origen ? jugada.destino : null,
                    }}
                  />
                  {jugada.origen && (
                    <Flecha
                      origen={jugada.origen}
                      destino={jugada.destino}
                      escala={fija.s}
                      color={colorDe(autor.asiento)}
                      esquiva
                    />
                  )}
                </g>
              )}
              {origen && destino ? (
                <Flecha origen={origen} destino={destino} escala={fija.s} />
              ) : (
                (origen || destino) &&
                [...activos].map((id) => (
                  <Flecha
                    key={id}
                    origen={origen ?? id}
                    destino={destino ?? id}
                    escala={fija.s}
                    fina
                  />
                ))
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
            callado={(!cerca && !conNombre.has(id)) || tapados.has(id)}
            elegido={id === seleccion}
            deAhi={jugada?.origen === id}
            activo={activos.has(id)}
            atenuado={enfoque.atenuar && !destaca(enfoque, id)}
            notas={notas}
            resultado={resultado?.territorio === id ? resultado : null}
            sitio={sitios?.get(id)}
            tabulable={id === entrada}
            alElegir={alElegir && elegir}
            alEnfocar={() => control.asegurar([etiquetaDe(id, cerca)])}
          />
        ))}
        {tarjeta && (
          <div className="aviso-mapa z-6!" style={posicion(etiquetaDe(tarjeta.id, cerca))}>
            {sitioTarjeta && (
              <Union sitio={sitioTarjeta} ancho={ANCHO_TARJETA} alto={altoTarjeta} />
            )}
            <div
              ref={cajaTarjeta}
              className="flotante"
              style={{
                left: (sitioTarjeta?.[0] ?? 0) - ANCHO_TARJETA / 2,
                top: (sitioTarjeta?.[1] ?? 0) - altoTarjeta / 2,
                width: ANCHO_TARJETA,
              }}
            >
              {tarjeta.contenido}
            </div>
          </div>
        )}
        <div role="status">
          {notas.aviso && avisando && avisoAbajo && (
            <div className="aviso-pie surgir" style={{ bottom: abajo + FRANJA + 8 }}>
              <TextoAviso {...notas.aviso} />
              <BotonEntendido alPulsar={notas.aviso.alCerrar} />
            </div>
          )}
          {notas.aviso && sitioAviso && (
            <div className="aviso-mapa surgir" style={posicion(etiquetaDe(sitioAviso.id, cerca))}>
              <Union sitio={sitioAviso.sitio} {...cajaAviso} />
              <div className="cuadro" style={junto(sitioAviso.sitio, cajaAviso.ancho, cajaAviso.alto)}>
                <TextoAviso {...notas.aviso} />
                <BotonEntendido alPulsar={notas.aviso.alCerrar} />
              </div>
            </div>
          )}
        </div>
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
          // En un móvil, con texto taparía territorios: va con los demás botones del mapa.
          className="boton absolute z-10 bg-noche ancha:left-6 estrecha:right-[113px] estrecha:size-11 estrecha:px-0 estrecha:sm:right-[121px]"
          style={estrecha ? { bottom: abajo + 12 } : { top: arriba + 24 }}
          onClick={enMundo ? control.verInicio : control.verMundo}
          aria-label={enMundo ? 'Ver mis territorios' : 'Ver todo el mundo'}
        >
          {estrecha ? (
            enMundo ? (
              <IconoMiZona />
            ) : (
              <IconoMundo />
            )
          ) : enMundo ? (
            'Ver mis territorios'
          ) : (
            'Ver todo el mundo'
          )}
        </button>
      )}
      {/* El mapa del final, en un móvil, es solo una franja. */}
      {(alElegir || !estrecha) && (
        <div
          role="group"
          aria-label="Zoom del mapa"
          className="absolute right-4 z-10 grid gap-px overflow-hidden rounded-[6px] sm:right-6 estrecha:grid-flow-col"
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

function TextoAviso({ objetivo, titulo, texto }: NonNullable<Notas['aviso']>) {
  return (
    <p className="min-w-0 text-[15px] leading-[18px]">
      {objetivo && <span className="mb-1 block">{objetivo}</span>}
      <b className="block text-[17px] leading-5">{titulo}</b>
      <span className="mt-0.5 block">{texto}</span>
    </p>
  );
}

function BotonEntendido({ alPulsar }: { alPulsar: () => void }) {
  return (
    <button type="button" className="boton min-h-11 px-4 py-0" onClick={alPulsar}>
      Entendido
    </button>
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

/** Medio dedo: a menos de esto del centro de una pastilla, se quería tocar esa pastilla. */
const ALCANCE_TOQUE = 22;

/**
 * Territorio cuya pastilla está más cerca de un toque, si hay alguna a su alcance. Con el mundo
 * entero en un móvil las pastillas distan menos de un dedo y las zonas de toque se pisan.
 */
export function masJunto(
  [x, y]: Punto,
  centro: (id: TerritorioId) => Punto,
): TerritorioId | null {
  let mejor: TerritorioId | null = null;
  let menor = ALCANCE_TOQUE;
  for (const id of TERRITORIO_IDS) {
    const [u, v] = centro(id);
    const distancia = Math.hypot(u - x, v - y);
    if (distancia >= menor) continue;
    menor = distancia;
    mejor = id;
  }
  return mejor;
}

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

/** Dentro del botón del territorio, cuyo centro es el de la pastilla. */
const junto = ([dx, dy]: Punto, ancho: number, alto: number): CSSProperties => ({
  left: `calc(50% + ${dx - ancho / 2}px)`,
  top: `calc(50% + ${dy - alto / 2}px)`,
  width: ancho,
  height: alto,
});

/** Línea de la pastilla a su etiqueta. Si están pegadas, no llega a verse. */
function Union({ sitio: [dx, dy], ancho, alto }: { sitio: Punto; ancho: number; alto: number }) {
  const [x, y] = enganche([0, 0], cajaDe({ ancho, alto }, [dx, dy]));
  return (
    <span
      className="union"
      style={{ width: Math.hypot(x, y), rotate: `${Math.atan2(y, x)}rad` }}
    />
  );
}

const posicion = ([x, y]: Punto) => ({ '--px': x, '--py': y }) as CSSProperties;

interface PropsRotulo {
  id: TerritorioId;
  vista: VistaPartida;
  cerca: boolean;
  /** Su nombre no cabe: solo se enseña al elegirlo. */
  callado: boolean;
  elegido: boolean;
  /** De él sale la orden que se está señalando. */
  deAhi: boolean;
  activo: boolean;
  atenuado: boolean;
  notas: Notas;
  resultado: ResultadoMapa | null;
  /** Centro de su etiqueta o de su resultado, respecto al de la pastilla. */
  sitio: Punto | undefined;
  tabulable: boolean;
  alElegir?: (id: TerritorioId, e: MouseEvent) => void;
  alEnfocar: () => void;
}

/** Tropas y nombre. Es también el botón con el que se elige el territorio. */
function Rotulo(p: PropsRotulo) {
  const { id, vista, cerca, sitio, resultado } = p;
  const etiqueta = p.notas.etiquetas?.get(id);
  const alerta = p.notas.alertas?.get(id);
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const capital = dueno?.capital === id;
  const { nombre } = MAPA[id];
  const color: CSSProperties = dueno
    ? { background: colorDe(dueno.asiento), color: sobreColorDe(dueno.asiento) }
    : {};
  const caja = resultado
    ? cajaResultado(resultado)
    : etiqueta && { ancho: anchoEtiqueta(etiqueta.texto), alto: ALTO_ETIQUETA };
  const contenido = (
    <>
      {sitio && caja && <Union sitio={sitio} {...caja} />}
      {capital && <IconoCapital className="corona" />}
      <span className="pastilla" style={color}>
        {dueno && <Simbolo asiento={dueno.asiento} tamano={12} plano />}
        {t.tropas}
        {alerta && <IconoAviso className="alerta" />}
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
      {sitio && caja && resultado ? (
        <span
          className="resultado surgir"
          data-bueno={resultado.bueno || undefined}
          style={junto(sitio, caja.ancho, caja.alto)}
        >
          <b>{resultado.titulo}</b>
          <span>{resultado.texto}</span>
        </span>
      ) : (
        sitio &&
        caja &&
        etiqueta && (
          <span
            className="etiqueta"
            data-tono={etiqueta.tono}
            style={junto(sitio, caja.ancho, caja.alto)}
          >
            {etiqueta.texto}
          </span>
        )
      )}
    </>
  );
  const comun = {
    className: 'rotulo',
    'data-elegido': p.elegido || undefined,
    'data-origen': p.deAhi || undefined,
    'data-callado': p.callado || undefined,
    'data-activo': p.activo || undefined,
    'data-atenuado': p.atenuado || undefined,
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
    alerta && alerta.toLowerCase(),
    etiqueta && etiqueta.texto.toLowerCase(),
    p.activo && p.notas.activo,
  ];
  return (
    <button
      type="button"
      {...comun}
      data-territorio={id}
      aria-label={descripcion.filter(Boolean).join(', ')}
      aria-pressed={p.elegido}
      tabIndex={p.tabulable ? 0 : -1}
      onClick={(e) => p.alElegir?.(id, e)}
      onFocus={(e) => e.target.matches(':focus-visible') && p.alEnfocar()}
    >
      {contenido}
    </button>
  );
}

import {
  CONTINENTES,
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
  type Ref,
} from 'react';
import { usePantallaBaja, usePantallaEstrecha } from '../ganchos';
import { colorDe, jugadorDe, Simbolo, sobreColorDe } from '../jugadores';
import { duenoDe } from '../partida/continentes';
import { IconoMiZona, IconoMundo } from '../partida/Iconos';
import type { RuedaMapa } from '../partida/Rueda';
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
  Lindes,
  LindesContinentes,
  Rutas,
  SIN_ENFOQUE,
  Zonas,
  type Enfoque,
} from './Capas';
import { ORILLAS_DE_CRUCE, sinCruzar, sitioDeOrilla, type Orilla } from './cruces';
import {
  cargarPaises,
  etiquetaDe,
  nivelDe,
  TERRITORIOS,
  type Nivel,
  type Paises,
  type Punto,
} from './datos';
import { useFondo } from './fondos';
import { Recogida } from './Recogida';
import {
  cajaDe,
  colocarAviso,
  colocarJunto,
  colocarRueda,
  enganche,
  type Escena,
  type PiezasRueda,
} from './etiquetas';
import {
  cajasDe,
  chocan,
  colocarContinentes,
  colocarPaises,
  nombresQueCaben,
  type Caja,
  type Lado,
} from './rotulos';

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
}

/** Detalles de los territorios que dependen del momento del turno. */
export interface Notas {
  /** Va a salir un aviso, aunque aún no esté: el mapa se encuadra dejándole sitio. */
  sitioParaAviso?: boolean;
  /** Explicación junto a lo que hay que tocar. */
  aviso?: { objetivo?: string; titulo: string; texto: string; alCerrar: () => void };
  /** Qué significa que un territorio esté activo, para quien no ve el brillo. */
  activo?: string;
}

const SIN_NOTAS: Notas = {};
const NINGUNO: ReadonlySet<TerritorioId> = new Set();
/** El aviso de la primera vez. En un móvil en horizontal, con el botón al lado. */
const AVISO = { ancho: 284, texto: 260, botones: 78 };
const AVISO_BAJO = { ancho: 390, texto: 236, botones: 28 };
function cajaDeAviso(aviso: NonNullable<Notas['aviso']>, bajo: boolean) {
  const { ancho, texto, botones } = bajo ? AVISO_BAJO : AVISO;
  const filas = (frase: string, letra: number) => Math.ceil((frase.length * letra) / texto);
  return {
    ancho,
    alto:
      botones +
      18 * filas(aviso.objetivo ?? '', 7.4) +
      20 * filas(aviso.titulo, 8.6) +
      18 * filas(aviso.texto, 7.4),
  };
}
const ANCHO_RESULTADO = 250;
const lineas = (texto: string, letra: number) =>
  Math.ceil((texto.length * letra) / (ANCHO_RESULTADO - 24));
const cajaResultado = ({ titulo, texto }: ResultadoMapa) => ({
  ancho: ANCHO_RESULTADO,
  alto: 14 + 22 * lineas(titulo, 9.4) + 18 * lineas(texto, 7.4),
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
  /** Enseña un momento lo que da cada territorio propio. */
  recogiendo?: boolean;
  /** Lo que se puede hacer con un territorio, en una rueda sobre él. */
  rueda?: RuedaMapa | null;
  /** Se ha tocado el mapa fuera de la rueda y de los territorios. */
  alTocarFuera?: () => void;
  /** Píxeles que tapan las barras. */
  arriba?: number;
  abajo?: number;
  /** Alto de lo que flota pegado a la barra de arriba, además de ella. */
  sobre?: number;
  /** Hay un botón para las propuestas de alianza en la fila de abajo. */
  conPropuesta?: boolean;
  control?: Ref<ControlMapa>;
}

/** En una pantalla estrecha se empieza sobre los territorios propios y los que se pueden tocar. */
const encuadrePropio = (ids: readonly TerritorioId[], margen: Margen) => (zona: Zona) =>
  encuadrar(contorno(ids.map((id) => TERRITORIOS[id].etiqueta)), zona, margen, ESCALA_PROPIA);

/** En un móvil, franja de botones que flotan sobre la barra de abajo, con su aire. */
const FRANJA = 56;
/** En un móvil en vertical, el aviso va encima de esa franja, a todo lo ancho. */
const ALTO_AVISO_MOVIL = 134;
/** Lo que más puede flotar sobre el mapa de un móvil: el resumen, una propuesta y el aviso. */
const AIRE_VERTICAL = { arriba: 132, abajo: FRANJA + ALTO_AVISO_MOVIL };
const AIRE_HORIZONTAL = { arriba: 0, abajo: FRANJA };
/** Lo que necesitan alrededor de su centro la pastilla de un territorio y su nombre. */
const AIRE_ROTULO = { x: 56, arriba: 48, abajo: 46 };

export function Mapamundi(props: Props) {
  const { vista, alElegir, seleccion = null, enfoque = SIN_ENFOQUE, jugada = null } = props;
  const { arriba = 0, abajo = 0, sobre = 0, notas = SIN_NOTAS, resultado = null } = props;
  const { rueda = null, alTocarFuera, conPropuesta = false, recogiendo = false } = props;
  const centroRueda = rueda?.id ?? null;
  // Solo cuenta lo que miden sus piezas, no que se hayan vuelto a pintar.
  const piezas = rueda ? JSON.stringify(rueda.piezas) : '';
  const marco = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const imagen = useFondo('dia');
  const estrecha = usePantallaEstrecha();
  const baja = usePantallaBaja();

  const propios = TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).join();
  const esMio = useCallback((id: TerritorioId) => propios.split(',').includes(id), [propios]);
  const avisando = notas.aviso !== undefined && !resultado;
  const conSitio = avisando || (notas.sitioParaAviso === true && !resultado);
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
              (avisoAbajo && conSitio ? ALTO_AVISO_MOVIL : 0),
          }
        : { x: 56, arriba: 56, abajo: 56 },
    [estrecha, baja, sobre, avisoAbajo, conSitio],
  );
  const encuadreInicial = useMemo(
    () =>
      estrecha && alElegir && propios
        ? encuadrePropio(
            [
              ...(propios.split(',') as TerritorioId[]),
              ...sinCruzar(enfoque.activos, propios.split(',') as TerritorioId[]),
            ],
            margen,
          )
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

  const nivel = nivelDe(fija.s);
  const cerca = nivel === 'cerca';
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

  const continentes = useMemo(
    () => colocarContinentes(nivel, fija.s, conNombre),
    [nivel, fija.s, conNombre],
  );

  const enPantalla = useCallback(
    (id: TerritorioId): Punto => {
      const [x, y] = etiquetaDe(id, nivel);
      return [x * fija.s + fija.x, y * fija.s + fija.y];
    },
    [nivel, fija],
  );
  const { activos } = enfoque;
  const avisoJunto = avisando && !avisoAbajo;
  /** En un móvil en horizontal no caben a la vez el aviso y los botones del mapa. */
  const sinBotones = baja && avisoJunto;
  const colocando = resultado !== null || avisoJunto || centroRueda !== null;
  const escena = useMemo<Escena | null>(() => {
    if (!colocando) return null;
    const cajas = TERRITORIO_IDS.map((id) => {
      const cifras = String(vista.territorios[id].tropas).length;
      return [id, cajasDe(id, nivel, enPantalla(id), cifras, conNombre.get(id))] as const;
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
              { x1: 0, x2: 156, y1: suelo - 44, y2: suelo },
              ...(sinBotones
                ? []
                : [{ x1: ancho - lado - 145, x2: ancho, y1: suelo - 44, y2: suelo }]),
            ]
          : [
              // La crónica, que puede ocupar varias líneas, y lo que va a su derecha.
              { x1: 0, x2: lado + 432, y1: suelo - 64, y2: suelo },
              { x1: lado + 432, x2: lado + (conPropuesta ? 906 : 646), y1: suelo - 44, y2: suelo },
              { x1: ancho - lado - 44, x2: ancho - lado, y1: suelo - 89, y2: suelo },
              { x1: 0, x2: lado + 180, y1: arriba, y2: arriba + 72 },
            ]),
        ...(sobre ? [{ x1: mitad - 290, x2: mitad + 290, y1: arriba, y2: arriba + sobre }] : []),
      ],
      marco: { x1: 6, x2: ancho - 6, y1: arriba + 6, y2: alto - abajo - 6 },
    };
  }, [colocando, vista, nivel, enPantalla, zona, estrecha, sinBotones, conPropuesta, abajo, arriba, sobre, cerca, conNombre]);
  const { sitioResultado, tapados } = useMemo(() => {
    if (!resultado || !escena) return { sitioResultado: null, tapados: NINGUNO };
    const id = resultado.territorio;
    const tamano = cajaResultado(resultado);
    const nombres = [...escena.nombres];
    const suyos = nombres.filter(([otro]) => destaca(enfoque, otro, esMio(otro)) || otro === id);
    const centro = colocarJunto(id, tamano, { ...escena, nombres: new Map(suyos) });
    const caja = cajaDe(tamano, centro);
    const [cx, cy] = enPantalla(id);
    return {
      // Respecto al centro de la pastilla, para que acompañe al mapa mientras se arrastra.
      sitioResultado: [centro[0] - cx, centro[1] - cy] as Punto,
      tapados: new Set(nombres.filter(([, n]) => chocan(caja, n)).map(([otro]) => otro)),
    };
  }, [resultado, enfoque, escena, enPantalla, esMio]);
  const { aviso } = notas;
  const cajaAviso = useMemo(
    () => (aviso ? cajaDeAviso(aviso, zona.alto <= 500) : { ancho: 0, alto: 0 }),
    [aviso, zona.alto],
  );
  const sitioAviso = useMemo(() => {
    const mios = propios.split(',') as TerritorioId[];
    // Sin nada que conquistar, se señala uno propio.
    const cerca = activos.size ? [...activos] : mios;
    const deQuienJuega = [...activos, ...mios];
    const sitio = avisoJunto && escena ? colocarAviso(cajaAviso, cerca, escena, deQuienJuega) : null;
    if (!sitio) return null;
    const [cx, cy] = enPantalla(sitio.id);
    return { id: sitio.id, sitio: [sitio.centro[0] - cx, sitio.centro[1] - cy] as Punto };
  }, [avisoJunto, escena, activos, propios, cajaAviso, enPantalla]);

  const sitioRueda = useMemo(() => {
    if (!centroRueda || !escena) return null;
    const { origen } = enfoque;
    const aVer = origen ? [escena.pastillas.get(origen), escena.nombres.get(origen)] : [];
    return colocarRueda(
      enPantalla(centroRueda),
      JSON.parse(piezas) as PiezasRueda,
      escena,
      aVer.filter((caja) => caja !== undefined),
    );
  }, [centroRueda, piezas, escena, enPantalla, enfoque]);

  // Las zonas del mapa no se redibujan cada vez que cambia la función.
  const elegirRef = useRef(alElegir);
  useEffect(() => {
    elegirRef.current = alElegir;
  });
  const elegir = useCallback(
    (id: TerritorioId, e: MouseEvent) => {
      // Con el teclado no hay punto que valga: es el que tiene el foco.
      if (!e.detail) return elegirRef.current?.(id);
      const toque = enHueco(e);
      const centro = (otro: TerritorioId) => proyectar(etiquetaDe(otro, nivel));
      const juntos = nivel === 'lejos' ? dudosos(toque, centro) : [];
      if (juntos.length) control.acercarse(juntos.map((otro) => etiquetaDe(otro, 'medio')));
      else elegirRef.current?.(masJunto(toque, centro) ?? id);
    },
    [nivel, control, enHueco, proyectar],
  );

  const alPulsarTecla = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as Element).closest('.rueda')) return;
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
  const { origen, destino } = enfoque;
  // El tabulador entra en el mapa por algo que se pueda tocar.
  const entrada =
    seleccion ??
    [...activos][0] ??
    TERRITORIO_IDS.find((id) => vista.territorios[id].dueno === vista.yo) ??
    TERRITORIO_IDS[0];
  const autor = jugada && jugadorDe(vista, jugada.jugadorId);

  return (
    <div className="absolute inset-0 overflow-clip bg-[#1a3f5e]">
      <div
        ref={marco}
        role="group"
        aria-label="Mapa del mundo"
        aria-describedby={alElegir ? 'ayuda-mapa' : undefined}
        className="mapamundi"
        data-nivel={nivel}
        onKeyDown={alPulsarTecla}
        onClick={(e) => {
          if (!(e.target as Element).closest('[data-territorio], .rueda, .boton, .vuelta')) alTocarFuera?.();
        }}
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
                  stroke="#0a1a2c"
                  strokeOpacity="0.45"
                  strokeWidth={1.1 / fija.s}
                  strokeLinejoin="round"
                />
              )}
              <Lindes escala={fija.s} />
              <Rutas escala={fija.s} />
              <Destacados enfoque={enfoque} escala={fija.s} esMio={esMio} />
              {!enfoque.atenuar && <LindesContinentes escala={fija.s} />}
              {jugada && autor && (
                <g key={`${jugada.origen}-${jugada.destino}`} className="surgir">
                  <Destacados
                    escala={fija.s}
                    esMio={esMio}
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
        {[...continentes].map(([id, punto]) => {
          const dueno = duenoDe(vista, id);
          return (
            <span
              key={id}
              className="continente"
              aria-hidden="true"
              data-entero={dueno ? true : undefined}
              style={posicion(punto)}
            >
              {dueno && <Simbolo asiento={dueno.asiento} tamano={14} />}
              {CONTINENTES[id].nombre}
            </span>
          );
        })}
        {ORILLAS_DE_CRUCE.map((orilla) => (
          <Vuelta
            key={orilla.territorio}
            orilla={orilla}
            sitio={sitioDeOrilla(orilla, nivel)}
            activa={
              activos.has(orilla.adonde) &&
              (origen ? origen === orilla.territorio : esMio(orilla.territorio))
            }
            alCruzar={
              alElegir &&
              (() => control.centrar([etiquetaDe(orilla.adonde, nivel), entradaDe(orilla)]))
            }
          />
        ))}
        {TERRITORIO_IDS.map((id) => (
          <Rotulo
            key={id}
            id={id}
            vista={vista}
            nivel={nivel}
            callado={(!cerca && !conNombre.has(id)) || tapados.has(id)}
            lado={conNombre.get(id)}
            elegido={id === seleccion}
            deAhi={jugada?.origen === id}
            activo={activos.has(id)}
            atenuado={enfoque.atenuar && !destaca(enfoque, id, esMio(id))}
            notas={notas}
            resultado={resultado?.territorio === id ? resultado : null}
            sitio={sitioResultado}
            tabulable={id === entrada}
            alElegir={alElegir && elegir}
            alEnfocar={() => control.asegurar([etiquetaDe(id, nivel)])}
          />
        ))}
        {recogiendo && <Recogida vista={vista} nivel={nivel} />}
        {rueda && sitioRueda && (
          <div
            className="sitio-rueda"
            data-encima={sitioRueda.encima || undefined}
            style={{ ...posicion(etiquetaDe(rueda.id, nivel)), ...entre(sitioRueda.limites) }}
          >
            {rueda.pintar(sitioRueda)}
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
            <div className="aviso-mapa surgir" style={posicion(etiquetaDe(sitioAviso.id, nivel))}>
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
      {!sinBotones && (!enMundo || encuadreInicial !== verMundo) && (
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
      {!sinBotones && (alElegir || !estrecha) && (
        <div
          role="group"
          aria-label="Zoom del mapa"
          // En fila: en columna taparía la etiqueta de la ruta que sale por ese borde.
          className="absolute right-4 z-10 grid grid-flow-col gap-px overflow-hidden rounded-[6px] sm:right-6"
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

/** El borde por el que se entra al otro lado. */
const entradaDe = ({ territorio, adonde }: Orilla) =>
  ORILLAS_DE_CRUCE.find((o) => o.territorio === adonde && o.adonde === territorio)!.borde;

/** Adónde lleva una ruta que sale por el borde del mapa. Al tocarla se va allí. */
function Vuelta(p: { orilla: Orilla; sitio: Punto; activa: boolean; alCruzar?: () => void }) {
  const { lado, texto, territorio } = p.orilla;
  const contenido = (
    <span>
      {lado === 'izquierda' && <i>◂</i>}
      {texto}
      {lado === 'derecha' && <i>▸</i>}
    </span>
  );
  const comun = {
    className: 'vuelta',
    'data-lado': lado,
    'data-activa': p.activa || undefined,
    style: posicion(p.sitio),
  };
  if (!p.alCruzar)
    return (
      <span {...comun} aria-hidden="true">
        {contenido}
      </span>
    );
  return (
    <button
      type="button"
      {...comun}
      tabIndex={-1}
      aria-label={`Desde ${MAPA[territorio].nombre} se pasa por mar ${texto}. Ver el otro lado`}
      onClick={p.alCruzar}
    >
      {contenido}
    </button>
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

/** Si otra pastilla queda casi igual de cerca que la primera, no se sabe cuál se quería tocar. */
const MARGEN_DUDA = 12;

/** Con el mapa muy lejos, los territorios entre los que duda un toque: antes hay que acercarse. */
export function dudosos(
  [x, y]: Punto,
  centro: (id: TerritorioId) => Punto,
): readonly TerritorioId[] {
  const alAlcance = TERRITORIO_IDS.map((id) => {
    const [u, v] = centro(id);
    return { id, distancia: Math.hypot(u - x, v - y) };
  }).filter(({ distancia }) => distancia < ALCANCE_TOQUE);
  const menor = Math.min(...alAlcance.map(({ distancia }) => distancia));
  const candidatos = alAlcance.filter(({ distancia }) => distancia < menor + MARGEN_DUDA);
  return candidatos.length > 1 ? candidatos.map(({ id }) => id) : [];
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
/** Lo que se pasa de aquí se queda en el borde, también mientras se arrastra el mapa. */
const entre = ({ x1, x2, y1, y2 }: Caja) =>
  ({ '--x1': `${x1}px`, '--x2': `${x2}px`, '--y1': `${y1}px`, '--y2': `${y2}px` }) as CSSProperties;

interface PropsRotulo {
  id: TerritorioId;
  vista: VistaPartida;
  nivel: Nivel;
  /** Su nombre no cabe: solo se enseña al elegirlo. */
  callado: boolean;
  /** Dónde va su nombre, si cabe. */
  lado: Lado | undefined;
  elegido: boolean;
  /** De él sale la orden que se está señalando. */
  deAhi: boolean;
  activo: boolean;
  atenuado: boolean;
  notas: Notas;
  resultado: ResultadoMapa | null;
  /** Centro del resultado, respecto al de la pastilla. */
  sitio: Punto | null;
  tabulable: boolean;
  alElegir?: (id: TerritorioId, e: MouseEvent) => void;
  alEnfocar: () => void;
}

/** Las tropas y el nombre. Es también el botón con el que se elige el territorio. */
function Rotulo(p: PropsRotulo) {
  const { id, vista, nivel, sitio, resultado } = p;
  const cerca = nivel === 'cerca';
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const { nombre } = MAPA[id];
  const color = dueno && {
    background: colorDe(dueno.asiento),
    color: sobreColorDe(dueno.asiento),
  };
  const caja = resultado && cajaResultado(resultado);
  const contenido = (
    <>
      {sitio && caja && <Union sitio={sitio} {...caja} />}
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
      {sitio && caja && (
        <span className="resultado surgir" style={junto(sitio, caja.ancho, caja.alto)}>
          <b>{resultado.titulo}</b>
          <span>{resultado.texto}</span>
        </span>
      )}
    </>
  );
  const comun = {
    className: 'rotulo',
    'data-mio': (dueno !== undefined && dueno.id === vista.yo) || undefined,
    'data-elegido': p.elegido || undefined,
    'data-origen': p.deAhi || undefined,
    'data-callado': p.callado || undefined,
    'data-lado': cerca ? undefined : p.lado,
    'data-activo': p.activo || undefined,
    'data-atenuado': p.atenuado || undefined,
    style: posicion(etiquetaDe(id, nivel)),
  };
  if (!p.alElegir)
    return (
      <span {...comun} aria-hidden="true">
        {contenido}
      </span>
    );
  const descripcion = [
    nombre,
    dueno?.id === vista.yo ? 'tuyo' : `de ${dueno?.apodo}`,
    tropas(t.tropas),
    t.agotadas > 0 && plural(t.agotadas, 'descansa', 'descansan'),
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

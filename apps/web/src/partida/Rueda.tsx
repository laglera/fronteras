import {
  MAPA,
  VECINOS,
  type OperacionDiplomatica,
  type Pacto,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { usePantallaBaja, usePantallaEstrecha } from '../ganchos';
import { colorDe, jugadorDe, Simbolo, sobreColorDe } from '../jugadores';
import type { PiezasRueda, SitioRueda, Tamano } from '../mapa/etiquetas';
import type { Consultas } from '../motor/consultas';
import type { EntradaCronica } from '../red/tipos';
import { faltanTropas, SIN_ATAQUES, sinAtaques, tropas } from '../textos';
import {
  ARCOS,
  cajaDeSector,
  contornoDeSector,
  enCirculo,
  medidasDe,
  type Lugar,
  type Medidas,
} from './aro';
import { BotonSeguro } from './BotonSeguro';
import { Cantidad } from './Cantidad';
import {
  IconoAlianza,
  IconoConfirmar,
  IconoConquistar,
  IconoLista,
  IconoMenos,
  IconoMover,
  IconoReforzar,
  IconoTraicion,
} from './Iconos';
import { alcanza, aliadoEn, planesDesde, type Plan } from './ordenes';
import { haRechazado } from './seguimiento';
import type { Orden, Turno } from './useTurno';

/*
 * La rueda: lo que se puede hacer con un territorio, en un círculo partido en sectores con el
 * territorio en el centro. Cada orden está siempre en el mismo sitio. Lo que no se puede hacer
 * también está, apagado, y dice por qué al tocarlo.
 */

interface Opcion {
  clave: string;
  lugar: Lugar;
  icono: ReactNode;
  texto: string;
  /** Segunda línea: el precio o la consecuencia. */
  detalle?: string;
  /** Por qué no se puede; null si se puede. */
  motivo: string | null;
  tono?: 'fuego';
  /** Con él se confirma lo elegido: es adonde va quien usa el teclado. */
  confirma?: boolean;
  /** Qué hace. Si cambia tras pulsarlo, ignora un momento los toques. */
  asunto?: string;
  alPulsar: () => void;
}

interface Contexto {
  vista: VistaPartida;
  cronica: readonly EntradaCronica[];
  turno: Turno;
  consultas: Consultas;
  /** Es mi turno, pero lo juega un bot. */
  relevado: boolean;
  diplomaciaOcupada: boolean;
  alOperar: (operacion: OperacionDiplomatica) => void;
  alTraicionar: (pacto: Pacto) => void;
}

/** Territorio alrededor del que se abre; null si lo que toca es elegir otro en el mapa. */
export const centroDe = (orden: Orden): TerritorioId | null =>
  orden.tipo === 'apuntar' ? null : orden.tipo === 'mover' ? orden.destino : orden.id;

/** Por qué no se puede ordenar nada ahora, o null. */
const sinTurno = ({ turno, relevado }: Contexto) =>
  turno.mio ? null : relevado ? 'Un bot juega por ti. Pulsa «Volver a jugar».' : 'No es tu turno.';

function opcionesDe(c: Contexto, orden: Orden): Opcion[] {
  switch (orden.tipo) {
    case 'propio':
      return deUnoPropio(c, orden.id);
    case 'atacar':
    case 'ajeno': {
      const plan = orden.tipo === 'atacar' ? orden.plan : null;
      const trato = diplomacia(c, orden.id);
      return [conquistar(c, orden.id, plan, trato ? 'mitadDeArriba' : 'entero'), ...(trato ?? [])];
    }
    default:
      return [];
  }
}

function deUnoPropio(c: Contexto, id: TerritorioId): Opcion[] {
  const { turno } = c;
  const { reforzar, mover, atacar } = turno.opciones.get(id)!;
  const libres = (n: number) => (n ? `${n} ${n === 1 ? 'libre' : 'libres'}` : undefined);
  const impide = sinTurno(c);
  return [
    {
      clave: 'atacar',
      lugar: 'arriba',
      icono: <IconoConquistar />,
      texto: 'Atacar',
      detalle: libres(atacar.maximo),
      motivo: impide ?? sinObjetivos(c, id),
      alPulsar: () => turno.empezar('atacar', id),
    },
    {
      clave: 'mover',
      lugar: 'derecha',
      icono: <IconoMover />,
      texto: 'Mover',
      detalle: libres(mover.maximo),
      motivo: impide ?? mover.motivo?.mensaje ?? null,
      alPulsar: () => turno.empezar('mover', id),
    },
    {
      clave: 'reforzar',
      lugar: 'izquierda',
      icono: <IconoReforzar />,
      texto: 'Reforzar',
      motivo: impide ?? reforzar.motivo?.mensaje ?? null,
      alPulsar: () => turno.empezar('reforzar', id),
    },
  ];
}

/** « 4 de sus tropas descansan hasta tu próximo turno.», o nada. */
function enDescanso(vista: VistaPartida, id: TerritorioId): string {
  const { agotadas } = vista.territorios[id];
  if (!agotadas) return '';
  return ` ${agotadas === 1 ? '1 de sus tropas descansa' : `${agotadas} de sus tropas descansan`} hasta tu próximo turno.`;
}

/** Por qué no se puede conquistar nada desde un territorio propio, o null. */
function sinObjetivos({ vista, turno }: Contexto, id: TerritorioId): string | null {
  if (sinAtaques(vista)) return `${SIN_ATAQUES} Prepara tus fronteras.`;
  const planes = planesDesde(turno.opciones, id);
  if (planes.some(alcanza)) return null;
  const [cerca] = [...planes].sort((a, b) => a.coste - a.maximo - (b.coste - b.maximo));
  return cerca
    ? `${faltanTropas(cerca.coste - cerca.maximo)} para conquistar ${MAPA[cerca.destino].nombre}, el más barato de los de al lado.${enDescanso(vista, id)}`
    : `Todo lo que hay al lado es tuyo${VECINOS[id].some((v) => aliadoEn(vista, v)) ? ' o de tu aliado' : ''}.`;
}

function conquistar(c: Contexto, id: TerritorioId, plan: Plan | null, lugar: Lugar): Opcion {
  const { vista, turno, consultas } = c;
  const aliado = aliadoEn(vista, id);
  const puede = plan !== null && alcanza(plan);
  const reforzar = puede ? Math.max(0, turno.cantidad - plan.libres) : 0;
  const precio = puede
    ? `cuesta ${turno.cantidad}, hay ${plan.libres} ${plan.libres === 1 ? 'libre' : 'libres'}`
    : `cuesta ${consultas.coste(vista, id)}`;
  const motivo = aliado
    ? `Tienes una alianza con ${aliado.apodo}: no podéis atacaros.`
    : (sinTurno(c) ??
      (sinAtaques(vista)
        ? `${SIN_ATAQUES} Prepara tus fronteras.`
        : !plan
          ? 'No tienes ningún territorio al lado.'
          : !puede
            ? `${faltanTropas(plan.coste - plan.maximo)}: cuesta ${plan.coste} y desde ${MAPA[plan.origen].nombre} puedes enviar ${plan.maximo}.${enDescanso(vista, plan.origen)}`
            : null));
  return {
    clave: 'conquistar',
    lugar,
    icono: <IconoConquistar />,
    texto: reforzar ? `Reforzar ${reforzar}` : 'Conquistar',
    detalle: reforzar ? `y conquistar por ${turno.cantidad}` : precio,
    motivo,
    tono: 'fuego',
    alPulsar: () => plan && turno.conquistar(plan),
  };
}

/** Lo que se puede tratar con el dueño de un territorio, o null si no hay con quién. */
function diplomacia(c: Contexto, id: TerritorioId): Opcion[] | null {
  const { vista, consultas, alOperar, alTraicionar } = c;
  const dueno = jugadorDe(vista, vista.territorios[id].dueno);
  // Entre dos no hay alianzas.
  if (!dueno || vista.jugadores.length === 2) return null;
  const pacto = vista.pactos.find((p) => [vista.yo, dueno.id].every((j) => p.jugadores.includes(j)));
  if (pacto)
    return [
      {
        clave: 'traicionar',
        lugar: 'mitadDeAbajo',
        icono: <IconoTraicion />,
        texto: 'Traicionar',
        motivo: null,
        alPulsar: () => alTraicionar(pacto),
      },
    ];
  const recibida = vista.propuestas.find((p) => p.de === dueno.id && p.para === vista.yo);
  const operacion: OperacionDiplomatica = recibida
    ? { tipo: 'responder', propuestaId: recibida.id, aceptar: true }
    : { tipo: 'proponer', para: dueno.id };
  const enviada = vista.propuestas.some((p) => p.de === vista.yo && p.para === dueno.id);
  const [texto, detalle] = recibida
    ? ['Aceptar', 'alianza']
    : enviada
      ? ['Alianza', 'propuesta']
      : ['Proponer', 'alianza'];
  return [
    {
      clave: 'alianza',
      lugar: 'mitadDeAbajo',
      icono: <IconoAlianza />,
      texto: texto!,
      detalle,
      motivo: consultas.comprobarDiplomacia(vista, operacion)?.mensaje ?? null,
      alPulsar: () => alOperar(operacion),
    },
  ];
}

/** Se está eligiendo cuántas tropas. */
const conCantidad = (orden: Orden) =>
  orden.tipo === 'reforzar' || orden.tipo === 'mover' || (orden.tipo === 'atacar' && orden.contando);

/** Menos, más y confirmar. */
function deCantidad(c: Contexto, orden: Orden, id: TerritorioId): Opcion[] {
  const { cantidad, minimo, maximo, alCantidad, mover, reforzar } = c.turno;
  const paso = (clave: string, texto: string, icono: ReactNode, lugar: Lugar, n: number): Opcion => ({
    clave,
    lugar,
    icono,
    texto,
    motivo: n < minimo || n > maximo ? '' : null,
    alPulsar: () => alCantidad(n),
  });
  const confirmar: Pick<Opcion, 'texto' | 'detalle' | 'motivo' | 'alPulsar'> =
    orden.tipo === 'atacar'
      ? conquistar(c, id, orden.plan, 'mitadDeAbajo')
      : {
          texto: `${orden.tipo === 'mover' ? 'Mover' : 'Reforzar'} ${cantidad}`,
          motivo: null,
          alPulsar: () => (orden.tipo === 'mover' ? mover(orden.origen, id) : reforzar(id)),
        };
  return [
    paso('menos', 'Una menos', <IconoMenos />, 'cuartoIzquierdo', cantidad - 1),
    paso('mas', 'Una más', <IconoReforzar />, 'cuartoDerecho', cantidad + 1),
    {
      ...confirmar,
      // Cuántas van ya se lee en el centro.
      detalle: confirmar.texto === 'Conquistar' ? undefined : confirmar.detalle,
      clave: 'confirmar',
      asunto: `${orden.tipo}-${id}-${maximo}`,
      lugar: 'mitadDeAbajo',
      icono: <IconoConfirmar />,
      tono: 'fuego',
      confirma: true,
    },
  ];
}

type Pantalla = 'ancha' | 'estrecha' | 'baja';
/** En un móvil en horizontal, lo que cabe siempre a un lado de la rueda; en vertical, a lo ancho. */
const ANCHO_NOTA: Record<Pantalla, number> = { ancha: 236, estrecha: 300, baja: 200 };
/** Lo que mide la explicación, según su texto: así se sabe dónde cabe antes de pintarla. */
function tamanoNota(texto: string, pantalla: Pantalla): Tamano {
  const ancho = ANCHO_NOTA[pantalla];
  return { ancho, alto: 18 + 20 * Math.ceil((texto.length * 7.9) / (ancho - 24)) };
}

/** Lo que se puede cambiar de un ataque sin salir de la rueda. */
interface Ajustes {
  /** El territorio del que sale, si hay varios. */
  origenes: boolean;
  /** Se pueden enviar más tropas de las que cuesta. */
  mas: boolean;
}
function ajustesDe(orden: Orden): Ajustes | null {
  if (orden.tipo !== 'atacar') return null;
  const { planes, plan, maximo, contando } = orden;
  const origenes = planes.length > 1;
  const mas = !contando && alcanza(plan) && maximo > plan.coste;
  return origenes || mas ? { origenes, mas } : null;
}
/** Lo más ancha que cabe en un móvil. */
const ANCHO_CAPSULA = 344;
/** La cápsula y si el nombre va en dos líneas, porque no cabe en una. */
function tamanoCapsula(
  orden: Orden,
  { origenes, mas }: Ajustes,
  baja: boolean,
): Tamano & { apretada: boolean } {
  const nombre = orden.tipo === 'atacar' ? MAPA[orden.plan.origen].nombre : '';
  const anchoOrigen = origenes ? 98 + 8.4 * nombre.length : 0;
  const anchoMas = mas ? 114 : 0;
  if (baja)
    return {
      ancho: origenes ? ANCHO_NOTA.baja : anchoMas,
      alto: origenes && mas ? 88 : 44,
      apretada: true,
    };
  const ancho = anchoOrigen + anchoMas;
  return { ancho: Math.min(ANCHO_CAPSULA, ancho), alto: 44, apretada: ancho > ANCHO_CAPSULA };
}

/** Lo que necesita el mapa para hacerle sitio a la rueda y pintarla. */
export interface RuedaMapa {
  id: TerritorioId;
  piezas: PiezasRueda;
  pintar: (sitio: SitioRueda) => ReactNode;
}

/** La rueda del territorio elegido, o null si no toca enseñarla. */
export function useRueda(c: Contexto): RuedaMapa | null {
  const { vista, turno } = c;
  const { orden } = turno;
  const baja = usePantallaBaja();
  const estrecha = usePantallaEstrecha();
  const id = orden && centroDe(orden);
  const contando = orden !== null && conCantidad(orden);
  /** Cambia con cada cosa que se elige en la rueda. */
  const paso = `${id}-${orden?.tipo}-${contando}`;
  const esSegundoToque = useSegundoToque(paso);
  if (!orden || !id || jugadorDe(vista, vista.yo)?.eliminado) return null;

  const dueno = jugadorDe(vista, vista.territorios[id].dueno);
  const motivo =
    turno.motivo ??
    (dueno && haRechazado(c.cronica, vista.yo, dueno.id)
      ? `${dueno.apodo} ha rechazado tu propuesta.`
      : null);
  const medidas = medidasDe(baja);
  const opciones = contando ? deCantidad(c, orden, id) : opcionesDe(c, orden);
  const ajustes = ajustesDe(orden);
  const capsula = ajustes && tamanoCapsula(orden, ajustes, baja);
  const nota = motivo ? tamanoNota(motivo, baja ? 'baja' : estrecha ? 'estrecha' : 'ancha') : null;
  return {
    id,
    piezas: {
      radio: medidas.radio,
      juntos: [capsula && { ancho: capsula.ancho, alto: capsula.alto, fijo: true }, nota].filter((pieza) => pieza !== null),
    },
    pintar: ({ punta, juntos }) => (
      <Rueda
        key={id}
        id={id}
        paso={paso}
        medidas={medidas}
        lugares={opciones.map((o) => o.lugar)}
        punta={punta}
        menuda={baja}
        esSegundoToque={esSegundoToque}
      >
        {opciones.map((o) => (
          <Sector
            key={o.clave}
            opcion={o}
            id={id}
            medidas={medidas}
            ocupado={
              o.clave === 'alianza' || o.clave === 'traicionar'
                ? c.diplomaciaOcupada
                : turno.mio && turno.ocupado
            }
            alExplicar={turno.explicar}
          />
        ))}
        {contando ? (
          <div className="eje" style={ejeDe(medidas)}>
            <Cantidad
              etiqueta={ETIQUETAS[orden.tipo] ?? ''}
              valor={turno.cantidad}
              minimo={turno.minimo}
              maximo={turno.maximo}
              alCambiar={turno.alCantidad}
            />
          </div>
        ) : (
          <Eje vista={vista} id={id} medidas={medidas} alPulsar={turno.soltar} />
        )}
        {capsula && orden.tipo === 'atacar' && (
          <div
            className="capsula"
            data-apretada={capsula.apretada || undefined}
            style={en(juntos[0]!, capsula)}
          >
            {ajustes.origenes && (
              <label className="origen">
                <span className="de-donde">
                  Desde <b>{MAPA[orden.plan.origen].nombre}</b>
                </span>
                <IconoLista />
                <select
                  aria-label="Desde"
                  value={orden.plan.origen}
                  disabled={turno.ocupado}
                  onChange={(e) => turno.atacarDesde(e.target.value as TerritorioId)}
                >
                  {orden.planes.map(({ origen, libres }) => (
                    <option key={origen} value={origen}>
                      {MAPA[origen].nombre} ({libres} {libres === 1 ? 'libre' : 'libres'})
                    </option>
                  ))}
                </select>
              </label>
            )}
            {ajustes.mas && (
              <button type="button" onClick={turno.contar}>
                Enviar más
              </button>
            )}
          </div>
        )}
        <div role="status">
          {motivo && nota && (
            <p className="nota surgir" style={en(juntos.at(-1)!, nota)}>
              {motivo}
            </p>
          )}
        </div>
      </Rueda>
    ),
  };
}

const ETIQUETAS: Partial<Record<Orden['tipo'], string>> = {
  atacar: 'Tropas que envías',
  mover: 'Tropas que mueves',
  reforzar: 'Tropas que pones',
};

const en = ([x, y]: readonly [number, number], { ancho, alto }: Tamano): CSSProperties => ({
  left: x - ancho / 2,
  top: y - alto / 2,
  width: ancho,
  height: alto,
});

/** El círculo del centro, con un poco de aire hasta los sectores. */
const ejeDe = ({ hueco }: Medidas) => en([0, 0], { ancho: 2 * hueco - 10, alto: 2 * hueco - 10 });

const DOBLE_CLIC = { ms: 500, px: 24 };

/**
 * El segundo toque de un doble clic cae donde el primero, aunque allí haya ya otra cosa: «Reforzar»
 * y la confirmación comparten sitio. Dos toques rápidos en sitios distintos sí valen.
 */
function useSegundoToque(paso: string): (e: MouseEvent) => boolean {
  const vigente = useRef(paso);
  const toques = useRef<{ x: number; y: number; ms: number; paso: string }[]>([]);
  useLayoutEffect(() => {
    vigente.current = paso;
  });
  useEffect(() => {
    const anotar = (e: globalThis.MouseEvent) => {
      if (!e.detail) return;
      const toque = { x: e.clientX, y: e.clientY, ms: Date.now(), paso: vigente.current };
      toques.current = [toque, ...toques.current.slice(0, 1)];
    };
    window.addEventListener('click', anotar, true);
    return () => window.removeEventListener('click', anotar, true);
  }, []);
  return (e) => {
    const [este, anterior] = toques.current;
    return (
      e.detail > 0 &&
      este !== undefined &&
      anterior !== undefined &&
      este.paso !== anterior.paso &&
      este.ms - anterior.ms < DOBLE_CLIC.ms &&
      Math.hypot(este.x - anterior.x, este.y - anterior.y) < DOBLE_CLIC.px
    );
  };
}

const FLECHAS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

function Rueda(p: {
  id: TerritorioId;
  paso: string;
  medidas: Medidas;
  lugares: readonly Lugar[];
  punta: number | null;
  menuda: boolean;
  esSegundoToque: (e: MouseEvent) => boolean;
  children: ReactNode;
}) {
  const { id, paso, medidas, lugares, punta } = p;
  const { radio, hueco } = medidas;
  const rueda = useRef<HTMLDivElement>(null);
  const conTeclado = useRef(false);

  // Quien juega con el teclado entra en la rueda al abrirse. El ratón y el dedo, no.
  useEffect(() => {
    const activo = document.activeElement;
    // Al cambiar de paso, el botón que tenía el foco puede haber desaparecido.
    const seguia = conTeclado.current && (!activo || activo === document.body);
    if (!seguia && !activo?.matches('[data-territorio]:focus-visible, .rueda :focus-visible')) return;
    const destino =
      rueda.current?.querySelector<HTMLElement>('[data-confirma]') ??
      rueda.current?.querySelector<HTMLElement>('.sector');
    destino?.focus({ preventScroll: true });
  }, [paso]);
  // Y al cerrarse vuelve a su territorio.
  useLayoutEffect(() => {
    const elemento = rueda.current;
    return () => {
      if (!elemento?.contains(document.activeElement)) return;
      document
        .querySelector<HTMLElement>(`button[data-territorio="${id}"]`)
        ?.focus({ preventScroll: true });
    };
  }, [id]);

  const alPulsarTecla = (e: KeyboardEvent) => {
    const salto = FLECHAS[e.key];
    const objetivo = e.target as HTMLElement;
    if (!salto || !objetivo.matches('.sector')) return;
    e.preventDefault();
    const todos = [...(rueda.current?.querySelectorAll<HTMLElement>('.sector') ?? [])];
    todos[(todos.indexOf(objetivo) + salto + todos.length) % todos.length]?.focus({
      preventScroll: true,
    });
  };

  return (
    <div
      ref={rueda}
      role="group"
      aria-label={`Qué hacer en ${MAPA[id].nombre}`}
      className="rueda"
      data-menuda={p.menuda || undefined}
      onKeyDown={alPulsarTecla}
      onFocus={(e) => (conTeclado.current = e.target.matches(':focus-visible'))}
      onClickCapture={(e) => p.esSegundoToque(e) && e.stopPropagation()}
    >
      <div className="aro" style={en([0, 0], { ancho: 2 * radio, alto: 2 * radio })} />
      {p.children}
      <svg className="trazos" width="1" height="1" aria-hidden="true">
        <circle r={radio} />
        <circle r={hueco} />
        {lugares.length > 1 &&
          lugares.map((lugar) => {
            const [x1, y1] = enCirculo(ARCOS[lugar].desde, hueco);
            const [x2, y2] = enCirculo(ARCOS[lugar].desde, radio);
            return <line key={lugar} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
        {punta !== null && (
          <path
            className="punta"
            d={`M${hueco} -10L${hueco + medidas.punta} 0L${hueco} 10Z`}
            transform={`rotate(${punta})`}
          />
        )}
      </svg>
    </div>
  );
}

function Sector(p: {
  opcion: Opcion;
  id: TerritorioId;
  medidas: Medidas;
  ocupado: boolean;
  alExplicar: (motivo: string) => void;
}) {
  const { opcion: o, medidas } = p;
  const { x, y, ancho, alto } = cajaDeSector(o.lugar, medidas);
  const [u, v] = ARCOS[o.lugar].texto;
  const signo = o.clave === 'menos' || o.clave === 'mas';
  return (
    <BotonSeguro
      asunto={o.asunto ?? `${o.clave}-${p.id}`}
      ocupado={p.ocupado}
      apagado={o.motivo !== null}
      className="sector"
      data-confirma={o.confirma}
      data-tono={o.tono}
      data-motivo={o.motivo || undefined}
      style={{
        left: x,
        top: y,
        width: ancho,
        height: alto,
        clipPath: `path(evenodd, "${contornoDeSector(o.lugar, medidas)}")`,
      }}
      alPulsar={() => (o.motivo === null ? o.alPulsar() : o.motivo && p.alExplicar(o.motivo))}
    >
      <span
        className={`letrero ${signo ? 'signo' : ''}`}
        style={{ left: u * medidas.radio - x, top: v * medidas.radio - y }}
      >
        {o.icono}
        <span className={signo ? 'sr-only' : ''}>
          {o.texto} {o.detalle && <span className="detalle">{o.detalle}</span>}
        </span>
      </span>
    </BotonSeguro>
  );
}

/** El territorio, con sus tropas. Tocarlo otra vez cierra la rueda. */
function Eje(p: {
  vista: VistaPartida;
  id: TerritorioId;
  medidas: Medidas;
  alPulsar: () => void;
}) {
  const { tropas: n, dueno } = p.vista.territorios[p.id];
  const jugador = jugadorDe(p.vista, dueno);
  return (
    <button
      type="button"
      className="eje"
      aria-label={`Cerrar: ${tropas(n)} en ${MAPA[p.id].nombre}`}
      style={{
        ...ejeDe(p.medidas),
        ...(jugador && {
          background: colorDe(jugador.asiento),
          color: sobreColorDe(jugador.asiento),
        }),
      }}
      onClick={p.alPulsar}
    >
      {jugador && <Simbolo asiento={jugador.asiento} tamano={14} plano />}
      {n}
    </button>
  );
}

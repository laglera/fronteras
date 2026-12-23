import {
  MAPA,
  type OperacionDiplomatica,
  type Pacto,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useAlto } from '../ganchos';
import { colorDe, jugadorDe, Simbolo, sobreColorDe } from '../jugadores';
import type { PiezasRueda, SitioRueda, Tamano } from '../mapa/etiquetas';
import type { Consultas } from '../motor/consultas';
import type { EntradaCronica } from '../red/tipos';
import { faltanTropas, tropas } from '../textos';
import { BotonSeguro } from './BotonSeguro';
import { Cantidad } from './Cantidad';
import {
  IconoAlianza,
  IconoConquistar,
  IconoMover,
  IconoReforzar,
  IconoTraicion,
} from './Iconos';
import { alcanza, aliadoEn, planesDesde, type Plan } from './ordenes';
import { haRechazado } from './seguimiento';
import type { Orden, Turno } from './useTurno';

/*
 * La rueda: lo que se puede hacer con un territorio, alrededor de él. Lo que no se puede hacer
 * también está, apagado, y dice por qué al tocarlo.
 */

interface Opcion {
  clave: string;
  icono: ReactNode;
  texto: string;
  /** Segunda línea: el precio o la consecuencia. */
  detalle?: string;
  /** Por qué no se puede; null si se puede. */
  motivo: string | null;
  tono?: 'fuego' | 'brasa';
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
      return [conquistar(c, orden.id, orden.plan), ...diplomacia(c, orden.id)];
    case 'ajeno':
      return [conquistar(c, orden.id, null), ...diplomacia(c, orden.id)];
    default:
      return [];
  }
}

function deUnoPropio(c: Contexto, id: TerritorioId): Opcion[] {
  const { turno } = c;
  const { reforzar, mover } = turno.opciones.get(id)!;
  const impide = sinTurno(c);
  return [
    {
      clave: 'reforzar',
      icono: <IconoReforzar />,
      texto: 'Reforzar',
      motivo: impide ?? reforzar.motivo?.mensaje ?? null,
      alPulsar: () => turno.empezar('reforzar', id),
    },
    {
      clave: 'atacar',
      icono: <IconoConquistar />,
      texto: 'Atacar',
      motivo: impide ?? sinObjetivos(turno, id),
      alPulsar: () => turno.empezar('atacar', id),
    },
    {
      clave: 'mover',
      icono: <IconoMover />,
      texto: 'Mover',
      motivo: impide ?? mover.motivo?.mensaje ?? null,
      alPulsar: () => turno.empezar('mover', id),
    },
  ];
}

/** Por qué no se puede conquistar nada desde un territorio propio, o null. */
function sinObjetivos({ opciones }: Turno, id: TerritorioId): string | null {
  const planes = planesDesde(opciones, id);
  if (planes.some(alcanza)) return null;
  const [cerca] = [...planes].sort((a, b) => a.coste - a.maximo - (b.coste - b.maximo));
  return cerca
    ? `${faltanTropas(cerca.coste - cerca.maximo)} para conquistar ${MAPA[cerca.destino].nombre}, el más barato de los de al lado.`
    : 'Al lado no hay ningún territorio que puedas atacar.';
}

function conquistar(c: Contexto, id: TerritorioId, plan: Plan | null): Opcion {
  const { vista, turno, consultas } = c;
  const aliado = aliadoEn(vista, id);
  const puede = plan !== null && alcanza(plan);
  const reforzar = puede ? Math.max(0, turno.cantidad - plan.libres) : 0;
  const precio = tropas(puede ? turno.cantidad : consultas.coste(vista, id));
  const motivo = aliado
    ? `Tienes una alianza con ${aliado.apodo}: no podéis atacaros.`
    : (sinTurno(c) ??
      (!plan
        ? 'No tienes ningún territorio al lado.'
        : !puede
          ? `${faltanTropas(plan.coste - plan.maximo)}: cuesta ${plan.coste} y desde ${MAPA[plan.origen].nombre} puedes enviar ${plan.maximo}.`
          : null));
  return {
    clave: 'conquistar',
    icono: <IconoConquistar />,
    texto: reforzar ? `Reforzar ${reforzar}` : 'Conquistar',
    detalle: reforzar ? 'y conquistar' : precio,
    motivo,
    tono: 'fuego',
    alPulsar: () => plan && turno.conquistar(plan),
  };
}

/** Lo que se puede tratar con el dueño de un territorio. */
function diplomacia(c: Contexto, id: TerritorioId): Opcion[] {
  const { vista, consultas, alOperar, alTraicionar } = c;
  const dueno = jugadorDe(vista, vista.territorios[id].dueno);
  // Entre dos no hay alianzas.
  if (!dueno || vista.jugadores.length === 2) return [];
  const pacto = vista.pactos.find((p) => [vista.yo, dueno.id].every((j) => p.jugadores.includes(j)));
  if (pacto)
    return [
      {
        clave: 'traicionar',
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
      icono: <IconoAlianza />,
      texto: texto!,
      detalle,
      motivo: consultas.comprobarDiplomacia(vista, operacion)?.mensaje ?? null,
      alPulsar: () => alOperar(operacion),
    },
  ];
}

const OPCION: Tamano = { ancho: 104, alto: 66 };
const ANCHO_CENTRO = 232;
const ANCHO_NOTA = 236;
/** Lo que mide la explicación, según su texto: así se sabe dónde cabe antes de pintarla. */
const altoNota = (texto: string) => 18 + 20 * Math.ceil((texto.length * 7.9) / (ANCHO_NOTA - 24));

const conMando = (orden: Orden) =>
  orden.tipo === 'reforzar' ||
  orden.tipo === 'mover' ||
  (orden.tipo === 'atacar' &&
    (orden.planes.length > 1 || (alcanza(orden.plan) && orden.maximo > orden.plan.coste)));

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
  const id = orden && centroDe(orden);
  const dueno = id && jugadorDe(vista, vista.territorios[id].dueno);
  const motivo =
    turno.motivo ??
    (dueno && haRechazado(c.cronica, vista.yo, dueno.id)
      ? `${dueno.apodo} ha rechazado tu propuesta.`
      : null);
  const caja = useRef<HTMLDivElement>(null);
  const centro = orden !== null && id !== null && conMando(orden);
  const alto = useAlto(caja, 142, `${centro}-${id}-${orden?.tipo}`);
  if (!orden || !id || jugadorDe(vista, vista.yo)?.eliminado) return null;
  const opciones = opcionesDe(c, orden);
  return {
    id,
    piezas: {
      centro: centro ? { ancho: ANCHO_CENTRO, alto } : null,
      opciones: opciones.map(() => OPCION),
      nota: motivo ? { ancho: ANCHO_NOTA, alto: altoNota(motivo) } : null,
    },
    pintar: (sitio) => (
      <Rueda key={id} id={id} paso={orden.tipo} motivo={motivo} sitio={sitio}>
        {centro ? (
          <div ref={caja} className="centro" style={{ ...en(sitio.centro, ANCHO_CENTRO, alto), height: 'auto' }}>
            <Mando vista={vista} turno={turno} orden={orden} id={id} />
          </div>
        ) : (
          <span className="eje" aria-hidden="true">
            <Pastilla vista={vista} id={id} />
          </span>
        )}
        {opciones.map((o, i) => (
          <BotonSeguro
            key={o.clave}
            asunto={`${o.clave}-${id}`}
            ocupado={o.clave === 'alianza' || o.clave === 'traicionar' ? c.diplomaciaOcupada : turno.mio && turno.ocupado}
            apagado={o.motivo !== null}
            className={`opcion ${o.tono ? `boton-${o.tono}` : ''}`}
            style={en(sitio.opciones[i]!, OPCION.ancho, OPCION.alto)}
            alPulsar={() => (o.motivo === null ? o.alPulsar() : turno.explicar(o.motivo))}
          >
            {o.icono}
            <span>
              {o.texto}{' '}
              {o.detalle && <span className="block font-normal">{o.detalle}</span>}
            </span>
          </BotonSeguro>
        ))}
      </Rueda>
    ),
  };
}

const en = ([x, y]: readonly [number, number], ancho: number, alto: number): CSSProperties => ({
  left: x - ancho / 2,
  top: y - alto / 2,
  width: ancho,
  height: alto,
});

const FLECHAS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

function Rueda(p: {
  id: TerritorioId;
  /** Cambia con cada cosa que se elige en la rueda. */
  paso: string;
  motivo: string | null;
  sitio: SitioRueda;
  children: ReactNode;
}) {
  const { id, paso, motivo, sitio } = p;
  const rueda = useRef<HTMLDivElement>(null);
  const conTeclado = useRef(false);
  const botones = () => [...(rueda.current?.querySelectorAll<HTMLElement>('button, select') ?? [])];

  // Quien juega con el teclado entra en la rueda al abrirse. El ratón y el dedo, no.
  useEffect(() => {
    const activo = document.activeElement;
    // Al cambiar de paso, el botón que tenía el foco puede haber desaparecido.
    const seguia = conTeclado.current && (!activo || activo === document.body);
    if (!seguia && !activo?.matches('[data-territorio]:focus-visible, .rueda :focus-visible')) return;
    const primero = rueda.current?.querySelector<HTMLElement>('[data-confirma], .opcion');
    primero?.focus({ preventScroll: true });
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
    if (!salto || !(objetivo instanceof HTMLButtonElement)) return;
    e.preventDefault();
    const todos = botones();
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
      onKeyDown={alPulsarTecla}
      onFocus={(e) => (conTeclado.current = e.target.matches(':focus-visible'))}
    >
      <svg className="radios" width="1" height="1" aria-hidden="true">
        {sitio.opciones.map(([x, y], i) => (
          <line key={i} x1={sitio.centro[0]} y1={sitio.centro[1]} x2={x} y2={y} />
        ))}
      </svg>
      {p.children}
      <div role="status">
        {motivo && sitio.nota && (
          <p className="nota surgir" style={en(sitio.nota, ANCHO_NOTA, altoNota(motivo))}>
            {motivo}
          </p>
        )}
      </div>
    </div>
  );
}

/** El centro de la rueda: cuántas tropas y, si no lo hace una opción, el botón para confirmar. */
function Mando(p: { vista: VistaPartida; turno: Turno; orden: Orden; id: TerritorioId }) {
  const { vista, turno, orden, id } = p;
  const { cantidad, ocupado } = turno;
  return (
    <>
      <p className="flex items-center justify-center gap-1.5 leading-5 font-bold">
        <Pastilla vista={vista} id={id} />
        <span className="min-w-0 truncate">{MAPA[id].nombre}</span>
      </p>
      {orden.tipo === 'atacar' && orden.planes.length > 1 && (
        <label className="grid gap-0.5 text-[15px]">
          Desde
          <select
            value={orden.plan.origen}
            disabled={ocupado}
            onChange={(e) => turno.atacarDesde(e.target.value as TerritorioId)}
            className="min-h-11 w-full min-w-0 rounded-[6px] bg-noche-3 px-2 font-bold"
          >
            {orden.planes.map(({ origen, libres }) => (
              <option key={origen} value={origen}>
                {MAPA[origen].nombre} ({libres} {libres === 1 ? 'libre' : 'libres'})
              </option>
            ))}
          </select>
        </label>
      )}
      {orden.tipo === 'atacar'
        ? alcanza(orden.plan) &&
          orden.maximo > orden.plan.coste && (
            <Cantidad
              etiqueta="Tropas que envías"
              valor={cantidad}
              minimo={orden.plan.coste}
              maximo={orden.maximo}
              alCambiar={turno.alCantidad}
            />
          )
        : 'maximo' in orden && (
            <>
              <Cantidad
                etiqueta={orden.tipo === 'mover' ? 'Tropas que mueves' : 'Tropas nuevas que pones'}
                valor={cantidad}
                maximo={orden.maximo}
                alCambiar={turno.alCantidad}
              />
              <BotonSeguro
                asunto={`${orden.tipo}-${id}-${orden.maximo}`}
                ocupado={ocupado}
                className="boton-brasa w-full text-lg"
                data-confirma
                alPulsar={() =>
                  orden.tipo === 'mover' ? turno.mover(orden.origen, id) : turno.reforzar(id)
                }
              >
                {orden.tipo === 'mover' ? 'Mover' : 'Reforzar'} {cantidad}
              </BotonSeguro>
            </>
          )}
    </>
  );
}

/** Las tropas que hay, como en el mapa. */
function Pastilla({ vista, id }: { vista: VistaPartida; id: TerritorioId }) {
  const { tropas: n, dueno } = vista.territorios[id];
  const jugador = jugadorDe(vista, dueno);
  return (
    <span
      className="flex h-6 shrink-0 items-center gap-1 rounded-full border-2 border-white bg-neutral px-1.5 text-noche"
      style={
        jugador && { background: colorDe(jugador.asiento), color: sobreColorDe(jugador.asiento) }
      }
    >
      {jugador && <Simbolo asiento={jugador.asiento} tamano={11} plano />}
      {n}
      <span className="sr-only"> tropas</span>
    </span>
  );
}

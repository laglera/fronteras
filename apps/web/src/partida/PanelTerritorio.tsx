import {
  BALANCE,
  MAPA,
  VECINOS,
  type Accion,
  type ErrorMotor,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { Jugador, jugadorDe } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import { NOMBRE_TERRENO, plural, tropas } from '../textos';
import { FormularioAtaque } from './FormularioAtaque';
import { Cantidad } from './Cantidad';

/** Orden que se está preparando desde el territorio seleccionado. */
export interface Orden {
  tipo: 'reclutar' | 'fortificar' | 'mover' | 'atacar';
  destino: TerritorioId | null;
  /** null = el máximo posible */
  cantidad: number | null;
}

interface Props {
  vista: VistaPartida;
  id: TerritorioId;
  opciones: OpcionesTerritorio;
  orden: Orden | null;
  alOrdenar: (orden: Orden | null) => void;
  /** Prepara un ataque desde otro territorio. */
  alAtacarDesde: (origen: TerritorioId, destino: TerritorioId) => void;
  alEnviar: (accion: Accion) => void;
  /** Por qué no se puede enviar nada ahora: sin conexión u orden en camino. */
  ocupado: boolean;
}

export function PanelTerritorio(props: Props) {
  const { vista, id } = props;
  const t = vista.territorios[id];
  const jugador = t.dueno ? jugadorDe(vista, t.dueno) : null;
  const mio = t.dueno === vista.yo;
  const esCapital = jugador?.capital === id;

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-3xl leading-tight font-black">{MAPA[id].nombre}</h2>
        <p>
          {t.dueno ? <Jugador vista={vista} id={t.dueno} /> : 'Neutral'}
          {esCapital && (mio ? ' · tu capital' : ' · su capital')}
        </p>
      </div>
      {mio && props.orden ? (
        <EnPreparacion key={props.orden.tipo} {...props} orden={props.orden} />
      ) : (
        <>
          <Variables vista={vista} id={id} />
          {mio ? <Ordenes {...props} /> : <Ataques {...props} />}
        </>
      )}
    </div>
  );
}

function Variables({ vista, id }: { vista: VistaPartida; id: TerritorioId }) {
  const t = vista.territorios[id];
  const { terreno, poblacionMaxima } = MAPA[id];
  const datosTerreno = BALANCE.terreno[terreno];
  const faltan = t.guarnicion - t.tropas;
  const decimal = (n: number) => n.toLocaleString('es');

  const datos: { nombre: string; valor: ReactNode; nota: string; alerta?: boolean }[] = [
    {
      nombre: 'Tropas',
      valor: t.tropas,
      nota: t.agotadas ? plural(t.agotadas, 'agotada', 'agotadas') : 'ninguna agotada',
    },
    {
      nombre: 'Guarnición',
      valor: t.guarnicion,
      nota: !t.dueno
        ? 'para ocuparlo'
        : faltan > 0
          ? faltan === 1
            ? 'falta 1 tropa'
            : `faltan ${faltan} tropas`
          : 'cubierta',
      alerta: t.dueno !== null && faltan > 0,
    },
    { nombre: 'Milicia', valor: t.milicia, nota: 'ayuda a defender' },
    { nombre: 'Población', valor: t.poblacion, nota: `de ${poblacionMaxima} máx.` },
    {
      nombre: 'Lealtad',
      valor: t.lealtad,
      nota:
        t.lealtad < BALANCE.lealtad.umbralRevuelta
          ? 'riesgo de revuelta'
          : `de ${BALANCE.lealtad.maxima}`,
      alerta: t.dueno !== null && t.lealtad < BALANCE.lealtad.umbralRevuelta,
    },
    {
      nombre: 'Suministro',
      valor: !t.dueno ? '–' : t.conSuministro ? 'Sí' : 'No',
      nota: !t.dueno ? 'no le afecta' : t.conSuministro ? 'llega a la capital' : 'aislado',
      alerta: t.dueno !== null && !t.conSuministro,
    },
    {
      nombre: 'Terreno',
      valor: NOMBRE_TERRENO[terreno],
      nota: `defensa ×${decimal(datosTerreno.defensa)}, comida ${datosTerreno.comida}`,
    },
    {
      nombre: 'Fortificación',
      valor: t.fortificacion,
      nota: `de ${BALANCE.fortificar.nivelMaximo} niveles`,
    },
  ];

  return (
    <dl className="mt-2 grid grid-cols-6 border-y border-tinta">
      {datos.map(({ nombre, valor, nota, alerta }, i) => (
        <div
          key={nombre}
          className={`${i < 6 ? 'col-span-2' : 'col-span-3'} border-linea px-2 py-1.5 ${i % 3 && i < 6 ? 'border-l' : ''} ${i === 7 ? 'border-l' : ''} ${i > 2 ? 'border-t' : ''} ${alerta ? 'bg-magenta-3' : ''}`}
        >
          <dt className="text-sm text-tinta-2">{nombre}</dt>
          <dd>
            <b className="block text-xl leading-none font-black">{valor}</b>
            <span
              className={`block text-sm leading-tight ${alerta ? 'font-bold text-magenta-2' : 'text-tinta-2'}`}
            >
              {nota}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const TITULOS: Record<Orden['tipo'], string> = {
  reclutar: 'Reclutar',
  fortificar: 'Fortificar',
  mover: 'Mover',
  atacar: 'Atacar',
};
const TIPOS = ['reclutar', 'fortificar', 'mover', 'atacar'] as const;

/** El formulario de una orden ocupa el panel entero, para que quepa junto al mapa. */
function EnPreparacion(props: ConOrden) {
  const { vista, id, orden, opciones, alOrdenar, alEnviar, ocupado } = props;
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus({ preventScroll: true }), []);
  const t = vista.territorios[id];
  return (
    <section className="mt-2 border-t border-tinta pt-2" aria-label="Orden en preparación">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <h3
            ref={titulo}
            tabIndex={-1}
            className="text-xl leading-tight font-black text-magenta focus:outline-none"
          >
            {TITULOS[orden.tipo]}
          </h3>
          <p className="text-base text-tinta-2">
            {tropas(t.tropas)}, guarnición {t.guarnicion}, población {t.poblacion}
          </p>
        </div>
        <button type="button" className="boton px-3" onClick={() => alOrdenar(null)}>
          Volver
        </button>
      </div>
      {orden.tipo === 'reclutar' && <Reclutar {...props} />}
      {orden.tipo === 'fortificar' && <Fortificar {...props} />}
      {orden.tipo === 'mover' && <Mover {...props} />}
      {orden.tipo === 'atacar' && (
        <FormularioAtaque
          vista={vista}
          origen={id}
          opciones={opciones.atacar}
          orden={orden}
          alOrdenar={alOrdenar}
          alEnviar={alEnviar}
          ocupado={ocupado}
        />
      )}
    </section>
  );
}

function Ordenes({ opciones, alOrdenar }: Props) {
  const motivos = TIPOS.map((tipo) => opciones[tipo].motivo);
  const primero = motivos[0];
  const comun = primero && motivos.every((m) => m?.codigo === primero.codigo) ? primero : null;

  if (comun) {
    return (
      <section className="mt-3">
        <h3 className="font-bold">Órdenes no disponibles</h3>
        <p className="text-tinta-2">{comun.mensaje}</p>
        {comun.codigo === 'noEsTuTurno' && (
          <p className="text-tinta-2">
            Mientras tanto puedes estudiar el mapa y negociar en «Pactos».
          </p>
        )}
      </section>
    );
  }

  const resumen: Record<Orden['tipo'], string> = {
    reclutar: `Hasta ${tropas(opciones.reclutar.maximo)}, a ${BALANCE.reclutar.oroPorTropa} de oro cada una`,
    fortificar: `Un nivel más por ${opciones.fortificar.coste} de oro`,
    mover: `Hasta ${tropas(opciones.mover.maximo)} a un territorio vecino`,
    atacar: `Hasta ${tropas(opciones.atacar.maximo)} contra un vecino`,
  };

  return (
    <section className="mt-3" aria-label="Órdenes">
      <ul className="border-b border-linea">
        {TIPOS.map((tipo) => {
          const motivo: ErrorMotor | null = opciones[tipo].motivo;
          return (
            <li key={tipo} className="border-t border-linea">
              {motivo ? (
                <p className="px-2 py-2 text-tinta-2">
                  <b>{TITULOS[tipo]}</b>
                  <span className="block text-base leading-tight">
                    No disponible: {motivo.mensaje}
                  </span>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    alOrdenar({ tipo, destino: null, cantidad: tipo === 'reclutar' ? 1 : null })
                  }
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-2 py-1.5 text-left hover:bg-papel-2"
                >
                  <span>
                    <b className="block text-lg leading-tight text-magenta">{TITULOS[tipo]}</b>
                    <span className="block leading-tight">{resumen[tipo]}</span>
                  </span>
                  <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
                    <path d="M2 2l6 6-6 6" fill="none" stroke="var(--color-magenta)" strokeWidth="2.5" />
                  </svg>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type ConOrden = Props & { orden: Orden };

function Reclutar({ id, opciones, orden, alOrdenar, alEnviar, ocupado }: ConOrden) {
  const { maximo } = opciones.reclutar;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        alEnviar({ tipo: 'reclutar', territorio: id, tropas: cantidad });
      }}
    >
      <Cantidad
        etiqueta="Tropas nuevas"
        valor={cantidad}
        maximo={maximo}
        alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
      />
      <p className="text-base leading-snug text-tinta-2">
        Salen de la población: un habitante por cada {BALANCE.reclutar.divisorPoblacion} tropas o
        fracción. Pueden actuar en este mismo turno.
      </p>
      <button className="boton boton-principal" disabled={ocupado}>
        Reclutar {tropas(cantidad)} por {cantidad * BALANCE.reclutar.oroPorTropa} de oro
      </button>
    </form>
  );
}

function Fortificar({ id, opciones, alEnviar, ocupado }: Props) {
  return (
    <div className="grid gap-2">
      <p className="text-base leading-snug text-tinta-2">
        Cada nivel aumenta la defensa del territorio un{' '}
        {Math.round(BALANCE.combate.defensaPorFortificacion * 100)} %. Si lo pierdes, quien lo
        ocupe conserva parte de la obra.
      </p>
      <button
        type="button"
        className="boton boton-principal"
        disabled={ocupado}
        onClick={() => alEnviar({ tipo: 'fortificar', territorio: id })}
      >
        Fortificar por {opciones.fortificar.coste} de oro
      </button>
    </div>
  );
}

function Mover({ vista, id, opciones, orden, alOrdenar, alEnviar, ocupado }: ConOrden) {
  const { maximo, destinos } = opciones.mover;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  const { destino } = orden;
  const quedan = vista.territorios[id].tropas - cantidad;
  const faltan = vista.territorios[id].guarnicion - quedan;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (destino) alEnviar({ tipo: 'mover', origen: id, destino, tropas: cantidad });
      }}
    >
      <fieldset>
        <legend className="mb-1 font-bold">¿Adónde? Elige aquí o en el mapa</legend>
        <div className="flex flex-wrap gap-2">
          {destinos.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === destino}
              className="boton aria-pressed:border-magenta aria-pressed:bg-magenta-3 aria-pressed:text-magenta-2"
              onClick={() => alOrdenar({ ...orden, destino: d })}
            >
              {MAPA[d].nombre} ({vista.territorios[d].tropas})
            </button>
          ))}
        </div>
      </fieldset>
      {destino && (
        <>
          <Cantidad
            etiqueta="Tropas que se mueven"
            valor={cantidad}
            maximo={maximo}
            alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
          />
          <p className="text-base leading-snug text-tinta-2">
            Llegan agotadas: defienden, pero no actúan hasta tu próximo turno. En {MAPA[id].nombre}{' '}
            {quedan === 1 ? 'queda' : 'quedan'} {quedan}
            {faltan > 0 && (
              <b className="text-magenta-2">
                , {faltan} menos de lo que pide su guarnición: perderá lealtad si sigue así
              </b>
            )}
            .
          </p>
          <button className="boton boton-principal" disabled={ocupado}>
            Mover {tropas(cantidad)} a {MAPA[destino].nombre}
          </button>
        </>
      )}
    </form>
  );
}

/** En un territorio que no es mío: desde dónde podría atacarlo. */
function Ataques({ vista, id, alAtacarDesde }: Props) {
  const consultas = useConsultas();
  const vecinosMios = VECINOS[id].filter((v) => vista.territorios[v].dueno === vista.yo);
  const desde = vecinosMios.map((origen) => {
    const { atacar } = consultas.opcionesTerritorio(vista, vista.yo, origen);
    const aqui = atacar.destinos.find((d) => d.territorio === id);
    return { origen, maximo: atacar.maximo, motivo: atacar.motivo ?? aqui?.motivo ?? null };
  });
  const primero = desde[0]?.motivo;
  const comun = primero && desde.every((d) => d.motivo?.codigo === primero.codigo) ? primero : null;

  return (
    <section className="mt-3">
      <h3 className="font-bold">Atacar este territorio</h3>
      {desde.length === 0 && (
        <p className="text-tinta-2">No tienes ningún territorio vecino desde el que atacarlo.</p>
      )}
      {comun ? (
        <p className="text-tinta-2">{comun.mensaje}</p>
      ) : (
        <ul className="mt-2 grid gap-2">
          {desde.map(({ origen, maximo, motivo }) =>
            motivo ? (
              <li key={origen} className="text-tinta-2">
                Desde {MAPA[origen].nombre}: {motivo.mensaje}
              </li>
            ) : (
              <li key={origen}>
                <button
                  type="button"
                  className="boton w-full"
                  onClick={() => alAtacarDesde(origen, id)}
                >
                  Preparar ataque desde {MAPA[origen].nombre} ({tropas(maximo)})
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

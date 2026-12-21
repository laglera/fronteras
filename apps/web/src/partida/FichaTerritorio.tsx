import {
  BALANCE,
  MAPA,
  VECINOS,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import { NOMBRE_TERRENO, plural, tropas } from '../textos';
import { TIPOS_ORDEN, TITULO_ORDEN, type Orden } from './orden';
import { Fila } from './Piezas';

interface Props {
  vista: VistaPartida;
  id: TerritorioId;
  opciones: OpcionesTerritorio;
  alOrdenar: (orden: Orden) => void;
  /** Prepara un ataque desde otro territorio. */
  alAtacarDesde: (origen: TerritorioId, destino: TerritorioId) => void;
}

/** Cómo está el territorio elegido y qué se puede hacer con él. */
export function FichaTerritorio(props: Props) {
  const { vista, id } = props;
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const mio = t.dueno === vista.yo;
  return (
    <Fila>
      <div className="w-46 min-w-0 estrecha:flex estrecha:w-full estrecha:flex-wrap estrecha:items-baseline estrecha:gap-x-3">
        <h2 className="text-[25px] leading-7 font-bold estrecha:text-[22px]">{MAPA[id].nombre}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[17px] text-niebla estrecha:mt-0 estrecha:text-base">
          {dueno ? (
            <>
              <Simbolo asiento={dueno.asiento} tamano={18} />
              <span className="max-w-36 truncate">{mio ? 'Tuyo' : dueno.apodo}</span>
              {dueno.esBot && <EtiquetaBot />}
              {dueno.capital === id && <span>Capital</span>}
            </>
          ) : (
            'Neutral'
          )}
        </p>
      </div>
      <Variables vista={vista} id={id} />
      <div className="min-w-0 flex-1 estrecha:basis-full">
        {mio ? <Ordenes {...props} /> : <Ataques {...props} />}
      </div>
    </Fila>
  );
}

function Variables({ vista, id }: { vista: VistaPartida; id: TerritorioId }) {
  const t = vista.territorios[id];
  const { terreno, poblacionMaxima } = MAPA[id];
  const { defensa, comida } = BALANCE.terreno[terreno];
  const conDueno = t.dueno !== null;
  const faltan = t.guarnicion - t.tropas;
  const enRevuelta = t.lealtad < BALANCE.lealtad.umbralRevuelta;
  const datos: { nombre: string; valor: ReactNode; nota?: string; alerta?: boolean }[] = [
    {
      nombre: 'Tropas',
      valor: t.tropas,
      nota: t.agotadas ? plural(t.agotadas, 'agotada', 'agotadas') : undefined,
    },
    {
      nombre: 'Guarnición',
      valor: t.guarnicion,
      nota: conDueno && faltan > 0 ? `${faltan === 1 ? 'falta' : 'faltan'} ${faltan}` : undefined,
      alerta: conDueno && faltan > 0,
    },
    { nombre: 'Población', valor: t.poblacion, nota: `de ${poblacionMaxima}` },
    {
      nombre: 'Lealtad',
      valor: t.lealtad,
      nota: conDueno && enRevuelta ? 'revuelta' : undefined,
      alerta: conDueno && enRevuelta,
    },
    { nombre: 'Milicia', valor: t.milicia },
    { nombre: 'Fortificación', valor: t.fortificacion, nota: `de ${BALANCE.fortificar.nivelMaximo}` },
    {
      nombre: 'Suministro',
      valor: !conDueno ? '–' : t.conSuministro ? 'Sí' : 'No',
      alerta: conDueno && !t.conSuministro,
    },
    {
      nombre: 'Terreno',
      valor: NOMBRE_TERRENO[terreno],
      nota: `×${defensa.toLocaleString('es')}`,
    },
  ];
  return (
    <dl
      className="grid shrink-0 grid-cols-4 gap-x-4 gap-y-2 estrecha:w-full estrecha:gap-x-2"
      title={`${NOMBRE_TERRENO[terreno]}: defensa ×${defensa.toLocaleString('es')} y ${comida} de comida por turno`}
    >
      {datos.map(({ nombre, valor, nota, alerta }) => (
        <div key={nombre} className={`min-w-18 estrecha:min-w-0 ${alerta ? 'text-ocaso' : ''}`}>
          <dt className={`text-[15px] leading-tight estrecha:text-[13px] ${alerta ? '' : 'text-niebla'}`}>
            {nombre}
          </dt>
          <dd className="leading-tight whitespace-nowrap">
            <b className="text-lg estrecha:text-base">{valor}</b>
            {nota && <span className="ml-1 text-[15px] estrecha:text-[13px]">{nota}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Ordenes({ opciones, alOrdenar }: Props) {
  const motivos = TIPOS_ORDEN.map((tipo) => opciones[tipo].motivo);
  const primero = motivos[0];
  if (primero && motivos.every((m) => m?.codigo === primero.codigo))
    return (
      <p className="text-lg text-niebla">
        {primero.mensaje}
        {primero.codigo === 'noEsTuTurno' && ' Mientras tanto puedes estudiar el mapa y negociar.'}
      </p>
    );

  const resumen: Record<Orden['tipo'], string> = {
    reclutar: `Hasta ${opciones.reclutar.maximo}, a ${BALANCE.reclutar.oroPorTropa} de oro`,
    fortificar: `Un nivel, ${opciones.fortificar.coste} de oro`,
    mover: `Hasta ${tropas(opciones.mover.maximo)}`,
    atacar: `Hasta ${tropas(opciones.atacar.maximo)}`,
  };
  return (
    <ul aria-label="Órdenes" className="grid grid-cols-4 gap-2 estrecha:grid-cols-2">
      {TIPOS_ORDEN.map((tipo) => {
        const { motivo } = opciones[tipo];
        return (
          <li key={tipo} className="grid min-w-0">
            {motivo ? (
              <p className="px-2 py-1 text-[13px] leading-[15px] text-niebla">
                <b className="block text-lg leading-6 text-humo">{TITULO_ORDEN[tipo]}</b>
                {motivo.mensaje}
              </p>
            ) : (
              <button
                type="button"
                className={`boton min-h-18 flex-col gap-0.5 px-2 estrecha:min-h-14 ${tipo === 'atacar' ? 'boton-fuego' : ''}`}
                onClick={() =>
                  alOrdenar({ tipo, destino: null, cantidad: tipo === 'reclutar' ? 1 : null })
                }
              >
                <span className="text-lg">{TITULO_ORDEN[tipo]}</span>
                <span className="text-[14px] font-normal">{resumen[tipo]}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** En un territorio que no es mío: desde dónde podría atacarlo. */
function Ataques({ vista, id, alAtacarDesde }: Props) {
  const consultas = useConsultas();
  const desde = VECINOS[id]
    .filter((v) => vista.territorios[v].dueno === vista.yo)
    .map((origen) => {
      const { atacar } = consultas.opcionesTerritorio(vista, vista.yo, origen);
      const aqui = atacar.destinos.find((d) => d.territorio === id);
      return { origen, maximo: atacar.maximo, motivo: atacar.motivo ?? aqui?.motivo ?? null };
    });
  if (desde.length === 0)
    return (
      <p className="text-lg text-niebla">
        No tienes ningún territorio conectado desde el que atacarlo.
      </p>
    );
  const primero = desde[0]?.motivo;
  if (primero && desde.every((d) => d.motivo?.codigo === primero.codigo))
    return <p className="text-lg text-niebla">{primero.mensaje}</p>;
  return (
    <ul aria-label="Atacar este territorio" className="flex flex-wrap gap-2">
      {desde.map(({ origen, maximo, motivo }) => (
        <li key={origen} className="estrecha:w-full">
          {motivo ? (
            <p className="max-w-60 px-2 text-[15px] leading-tight text-niebla estrecha:max-w-none">
              Desde {MAPA[origen].nombre}: {motivo.mensaje}
            </p>
          ) : (
            <button
              type="button"
              className="boton boton-fuego flex-col gap-0 estrecha:w-full"
              onClick={() => alAtacarDesde(origen, id)}
            >
              <span>Atacar desde {MAPA[origen].nombre}</span>
              <span className="text-[14px] font-normal">Hasta {tropas(maximo)}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

import {
  MAPA,
  type Accion,
  type Certeza,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import { useConsultas } from '../motor/consultas';
import { entre, pronombre, tropas } from '../textos';
import { Cantidad } from './Cantidad';
import type { Orden } from './orden';
import { Fila, Mensaje } from './Piezas';

interface Props {
  vista: VistaPartida;
  origen: TerritorioId;
  destino: TerritorioId;
  opciones: OpcionesTerritorio['atacar'];
  orden: Orden;
  alOrdenar: (orden: Orden) => void;
  alEnviar: (accion: Accion) => void;
  alVerCalculo: () => void;
  ocupado: boolean;
}

/** El ataque elegido, con su consecuencia por delante. */
export function Ataque(props: Props) {
  const { vista, origen, destino, opciones, orden, alOrdenar, alEnviar, ocupado } = props;
  const consultas = useConsultas();
  const { maximo } = opciones;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  const consulta = consultas.vistaPreviaCombate(vista, vista.yo, {
    origen,
    destino,
    tropas: cantidad,
  });
  const segura = consulta.ok ? consulta.previa.tropasParaOcupacionSegura : null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (consulta.ok && !ocupado) alEnviar({ tipo: 'atacar', origen, destino, tropas: cantidad });
      }}
    >
      <Fila>
        <Cantidad
          etiqueta="Tropas que envías"
          valor={cantidad}
          maximo={maximo}
          alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
        />
        {consulta.ok ? (
          <>
            <Mensaje titulo={titular(consulta.previa, destino)}>
              {explicar(consulta.previa, destino)}{' '}
              <span className="inline-flex flex-wrap gap-x-4 text-base estrecha:mt-1 estrecha:flex">
                {segura !== null && consulta.previa.ocupacion !== 'segura' && segura <= maximo && (
                  <button
                    type="button"
                    className="enlace estrecha:min-h-11"
                    onClick={() => alOrdenar({ ...orden, cantidad: segura })}
                  >
                    Enviar {segura} para asegurar{pronombre(destino)}
                  </button>
                )}
                <button
                  type="button"
                  className="enlace estrecha:min-h-11"
                  onClick={props.alVerCalculo}
                >
                  Ver el cálculo
                </button>
              </span>
            </Mensaje>
            <Pronostico previa={consulta.previa} />
          </>
        ) : (
          <Mensaje titulo="Este ataque no es posible">{consulta.error.mensaje}</Mensaje>
        )}
        <button
          className="boton boton-fuego h-16 min-w-34 text-[22px] estrecha:h-13 estrecha:w-full"
          disabled={ocupado || !consulta.ok}
        >
          Atacar
        </button>
      </Fila>
    </form>
  );
}

function porcentaje(certeza: Certeza, probabilidad: number): number {
  if (certeza === 'imposible') return 0;
  if (certeza === 'segura') return 100;
  // Mientras no sea seguro ni imposible, no se redondea hasta parecerlo.
  return Math.min(99, Math.max(1, Math.round(probabilidad * 100)));
}

function Pronostico({ previa: p }: { previa: VistaPreviaCombate }) {
  const filas = [
    { nombre: 'Ganar', valor: porcentaje(p.victoria, p.probabilidadVictoria) },
    { nombre: 'Ocupar', valor: porcentaje(p.ocupacion, p.probabilidadOcupacion) },
  ];
  return (
    <dl aria-label="Probabilidades" className="grid shrink-0 gap-1.5 text-[17px] estrecha:-order-1 estrecha:ml-auto">
      {filas.map(({ nombre, valor }) => (
        <div key={nombre} className="flex items-center">
          <dt className="w-18.5">{nombre}</dt>
          <dd className="contents">
            <span
              aria-hidden="true"
              className="h-1.5 w-27 overflow-hidden rounded-full bg-[#33506d] estrecha:hidden"
            >
              <span className="block h-full bg-white" style={{ width: `${valor}%` }} />
            </span>
            <b className="w-15 text-right whitespace-nowrap">{valor} %</b>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const PROBABLE = 0.5;

export function titular(p: VistaPreviaCombate, destino: TerritorioId): string {
  const quedar = `quedárte${pronombre(destino)}`;
  if (p.victoria === 'imposible') return 'No puedes ganar';
  if (p.ocupacion === 'segura') return `Ganas y te ${pronombre(destino)} quedas`;
  const gana = p.probabilidadVictoria;
  if (gana < PROBABLE) return 'Lo más probable es que pierdas';
  const inicio = gana >= 0.85 ? 'Ganas' : 'Puedes ganar';
  if (p.ocupacion === 'imposible') return `${inicio}, pero no puedes ${quedar}`;
  return p.probabilidadOcupacion < PROBABLE
    ? `${inicio}, pero es difícil ${quedar}`
    : `${inicio} y puedes ${quedar}`;
}

export function explicar(p: VistaPreviaCombate, destino: TerritorioId): string {
  const { nombre } = MAPA[destino];
  if (!p.supervivientes)
    return `Con ${tropas(p.enviadas)} no superas la defensa de ${nombre}. Harían falta ${p.tropasParaOcupacionSegura} para asegurar${pronombre(destino)}.`;
  const exige = `La población de ${nombre} exige ${tropas(p.guarnicionNecesaria)}`;
  if (p.supervivientes.max < p.guarnicionNecesaria) return `${exige} y te quedarían menos.`;
  return `${exige} y, si ganas, te ${p.supervivientes.max === 1 ? 'quedaría' : 'quedarían'} ${entre(p.supervivientes)}.`;
}

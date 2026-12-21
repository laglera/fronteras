import {
  BALANCE,
  MAPA,
  type Accion,
  type Certeza,
  type OpcionesTerritorio,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import { useConsultas } from '../motor/consultas';
import { jugadorDe, Simbolo } from '../jugadores';
import { tropas } from '../textos';
import { Cantidad } from './Cantidad';
import type { Orden } from './PanelTerritorio';

interface Props {
  vista: VistaPartida;
  origen: TerritorioId;
  opciones: OpcionesTerritorio['atacar'];
  orden: Orden;
  alOrdenar: (orden: Orden) => void;
  alEnviar: (accion: Accion) => void;
  ocupado: boolean;
}

export function FormularioAtaque(props: Props) {
  const { vista, origen, opciones, orden, alOrdenar, alEnviar, ocupado } = props;
  const consultas = useConsultas();
  const { maximo } = opciones;
  const cantidad = Math.min(orden.cantidad ?? maximo, maximo);
  const { destino } = orden;
  const posibles = opciones.destinos.filter((d) => !d.motivo);
  const imposibles = opciones.destinos.filter((d) => d.motivo);
  const consulta =
    destino &&
    consultas.vistaPreviaCombate(vista, vista.yo, { origen, destino, tropas: cantidad });

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (destino) alEnviar({ tipo: 'atacar', origen, destino, tropas: cantidad });
      }}
    >
      <fieldset>
        <legend className="mb-1 font-bold">¿A quién? Elige aquí o en el mapa</legend>
        <div className="flex flex-wrap gap-2">
          {posibles.map(({ territorio }) => {
            const dueno = vista.territorios[territorio].dueno;
            const rival = dueno && jugadorDe(vista, dueno);
            return (
              <button
                key={territorio}
                type="button"
                aria-pressed={territorio === destino}
                className="boton aria-pressed:border-magenta aria-pressed:bg-magenta-3 aria-pressed:text-magenta-2"
                onClick={() => alOrdenar({ ...orden, destino: territorio })}
              >
                {rival && <Simbolo asiento={rival.asiento} />}
                {MAPA[territorio].nombre} ({vista.territorios[territorio].tropas})
              </button>
            );
          })}
        </div>
        {imposibles.map(({ territorio, motivo }) => (
          <p key={territorio} className="mt-1 text-base leading-tight text-tinta-2">
            {MAPA[territorio].nombre}: {motivo?.mensaje}
          </p>
        ))}
      </fieldset>

      {destino && consulta && (
        <>
          <Cantidad
            etiqueta="Tropas que envías"
            valor={cantidad}
            maximo={maximo}
            alCambiar={(n) => alOrdenar({ ...orden, cantidad: n })}
          />
          {consulta.ok ? (
            <>
              <VistaPrevia
                previa={consulta.previa}
                destino={destino}
                vista={vista}
                maximo={maximo}
                alUsar={(n) => alOrdenar({ ...orden, cantidad: n })}
              />
              <button className="boton boton-principal" disabled={ocupado}>
                Atacar {MAPA[destino].nombre} con {tropas(cantidad)}
              </button>
            </>
          ) : (
            <p className="font-bold">{consulta.error.mensaje}</p>
          )}
        </>
      )}
    </form>
  );
}

function porcentaje(certeza: Certeza, probabilidad: number): string {
  if (certeza === 'imposible') return '0 %';
  if (certeza === 'segura') return '100 %';
  // Mientras no sea seguro ni imposible, no se redondea hasta parecerlo.
  return `${Math.min(99, Math.max(1, Math.round(probabilidad * 100)))} %`;
}

const GANAR: Record<Certeza, string> = {
  imposible: 'No puedes ganar',
  posible: 'Puedes ganar',
  segura: 'Ganas seguro',
};
const OCUPAR: Record<Certeza, string> = {
  imposible: 'No puedes ocupar',
  posible: 'Puedes ocupar',
  segura: 'Ocupas seguro',
};

const rango = ({ min, max }: { min: number; max: number }) =>
  min === max ? `${min}` : `entre ${min} y ${max}`;

/** Qué va a pasar, con palabras. */
function explicar(p: VistaPreviaCombate, lugar: string, conDueno: boolean): string {
  if (p.victoria === 'imposible' || !p.supervivientes)
    return `Con ${tropas(p.enviadas)} no superas la defensa de ${lugar}.`;

  const quedan = `te quedarían ${rango(p.supervivientes)} tropas y hacen falta ${p.guarnicionNecesaria} para controlar a su población`;
  const sinOcupar = `${lugar} perdería sus tropas y ${BALANCE.combate.lealtadPerdidaSinOcupacion} de lealtad, pero seguiría siendo ${conDueno ? 'de su dueño' : 'neutral'}, y tus supervivientes volverían agotados.`;

  if (p.ocupacion === 'imposible')
    return `Puedes ganar, pero no quedarte con el territorio: ${quedan}. ${sinOcupar}`;
  if (p.ocupacion === 'posible')
    return `Depende de la suerte. Si ganas, ${quedan}. Con menos, ganarías sin ocuparlo.`;
  return `Ganas y te lo quedas: ${quedan}. Tus supervivientes lo ocupan y quedan agotados.`;
}

interface PropsPrevia {
  previa: VistaPreviaCombate;
  destino: TerritorioId;
  vista: VistaPartida;
  maximo: number;
  alUsar: (cantidad: number) => void;
}

function VistaPrevia({ previa: p, destino, vista, maximo, alUsar }: PropsPrevia) {
  const decimal = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });
  const segura = p.tropasParaOcupacionSegura;
  const lugar = MAPA[destino].nombre;
  return (
    <section aria-label="Vista previa del combate" className="border border-tinta bg-papel">
      <div className="grid grid-cols-2 border-b border-tinta" aria-live="polite">
        <Pronostico texto={GANAR[p.victoria]} certeza={p.victoria} valor={p.probabilidadVictoria} />
        <Pronostico
          texto={OCUPAR[p.ocupacion]}
          certeza={p.ocupacion}
          valor={p.probabilidadOcupacion}
        />
      </div>
      <div className="grid gap-2 p-2.5">
        <Escala previa={p} />
        <p className="leading-snug">
          {explicar(p, lugar, vista.territorios[destino].dueno !== null)}
        </p>
        {p.ocupacion !== 'segura' &&
          (segura <= maximo ? (
            <button type="button" className="boton" onClick={() => alUsar(segura)}>
              Enviar {segura} para ocuparlo seguro
            </button>
          ) : (
            <p className="leading-snug">
              Para ocuparlo seguro harían falta <b>{tropas(segura)}</b>; desde aquí puedes enviar{' '}
              {maximo}.
            </p>
          ))}
        <details className="text-base">
          <summary className="font-bold">Cómo se calcula</summary>
          <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3">
            <dt>Tu ataque{p.conSuministro ? '' : ', sin suministro'}</dt>
            <dd className="text-right font-bold">
              {decimal(p.ataque.min)} a {decimal(p.ataque.max)}
            </dd>
            <dt>Su defensa</dt>
            <dd className="text-right font-bold">
              {decimal(p.defensa.min)} a {decimal(p.defensa.max)}
            </dd>
            <dt>Tropas, milicia y apoyo aliado</dt>
            <dd className="text-right">
              {p.tropasDefensoras} + {p.milicia} + {p.apoyoAliado}
            </dd>
            <dt>Bajas si pierdes</dt>
            <dd className="text-right">
              {Math.round(BALANCE.combate.bajasAtacanteDerrota * 100)} % de lo que envías
            </dd>
            <dt>Terreno y fortificación</dt>
            <dd className="text-right">
              ×{p.defensaTerreno.toLocaleString('es')} y ×{p.defensaFortificacion.toLocaleString('es')}
            </dd>
          </dl>
        </details>
      </div>
    </section>
  );
}

function Pronostico(p: { texto: string; certeza: Certeza; valor: number }) {
  const tono =
    p.certeza === 'imposible'
      ? 'bg-papel-2 text-tinta-2'
      : p.certeza === 'segura'
        ? 'bg-tinta text-papel'
        : 'bg-papel';
  return (
    <p className={`px-2.5 py-1.5 last:border-l last:border-tinta ${tono}`}>
      <b className="block text-3xl leading-none font-black">{porcentaje(p.certeza, p.valor)}</b>
      <span className="font-bold">{p.texto}</span>
    </p>
  );
}

/** Barra de escala: de las tropas enviadas, cuántas sobreviven y dónde queda la guarnición. */
function Escala({ previa: p }: { previa: VistaPreviaCombate }) {
  const total = Math.max(p.enviadas, p.guarnicionNecesaria, 1);
  const x = (n: number) => 6 + (n / total) * 288;
  const marca = x(p.guarnicionNecesaria);
  const alDerecho = marca > 210;
  return (
    <svg viewBox="0 0 300 52" className="w-full" aria-hidden="true">
      <text x={alDerecho ? marca - 6 : marca + 6} y="12" fontSize="14" fontWeight="700" textAnchor={alDerecho ? 'end' : 'start'} fill="var(--color-magenta-2)">
        guarnición: {p.guarnicionNecesaria}
      </text>
      {Array.from({ length: total }, (_, i) => (
        <rect
          key={i}
          x={x(i)}
          y="19"
          width={288 / total}
          height="11"
          fill={
            p.supervivientes && i < p.supervivientes.min
              ? 'var(--color-tinta)'
              : p.supervivientes && i < p.supervivientes.max
                ? 'var(--color-borde)'
                : 'var(--color-papel)'
          }
          stroke="var(--color-tinta)"
        />
      ))}
      <path d={`M${marca} 2V35`} stroke="var(--color-magenta)" strokeWidth="3" />
      <text x="6" y="47" fontSize="14" fill="var(--color-tinta)">
        {p.supervivientes ? `sobreviven ${rango(p.supervivientes)}` : `envías ${p.enviadas} y no puedes ganar`}
      </text>
      <text x="294" y="47" fontSize="14" textAnchor="end" fill="var(--color-tinta)">
        {p.supervivientes ? `envías ${p.enviadas}` : ''}
      </text>
    </svg>
  );
}

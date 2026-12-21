import type { Accion, TerritorioId, VistaPartida } from '@fronteras/shared';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { usePantallaEstrecha } from '../ganchos';
import { jugadorDe } from '../jugadores';
import { Mapa } from '../mapa/Mapa';
import { useConsultas } from '../motor/consultas';
import { Cabecera } from '../partida/Cabecera';
import { Cronica } from '../partida/Cronica';
import { Informe } from '../partida/Informe';
import { Marcador } from '../partida/Marcador';
import { Pactos } from '../partida/Pactos';
import { PanelTerritorio, type Orden } from '../partida/PanelTerritorio';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { textoEvento } from '../textos';

const PESTANAS = ['territorio', 'pactos', 'cronica'] as const;
type Pestana = (typeof PESTANAS)[number];
const TITULO: Record<Pestana, string> = {
  territorio: 'Territorio',
  pactos: 'Pactos',
  cronica: 'Crónica',
};

interface Props {
  cliente: ClientePartida;
  estado: EstadoCliente;
  vista: VistaPartida;
}

export function Partida({ cliente, estado, vista }: Props) {
  const consultas = useConsultas();
  const estrecha = usePantallaEstrecha();
  const base = useId();
  const panel = useRef<HTMLDivElement>(null);
  const yo = jugadorDe(vista, vista.yo);
  const [seleccion, setSeleccion] = useState<TerritorioId | null>(yo?.capital ?? null);
  const [orden, setOrden] = useState<Orden | null>(null);
  const [enviadaEn, setEnviadaEn] = useState<number | null>(null);
  const [pestana, setPestana] = useState<Pestana>('territorio');
  const [informeVisto, setInformeVisto] = useState(0);

  const sinConexion = estado.conexion !== 'conectado';
  const accionPendiente = estado.pendiente.accion !== null;
  const ocupado = sinConexion || accionPendiente;

  // Si la orden ha cambiado la partida, ya está cumplida y se cierra su formulario.
  useEffect(() => {
    if (enviadaEn === null || accionPendiente) return;
    if (estado.version !== enviadaEn) setOrden(null);
    setEnviadaEn(null);
  }, [accionPendiente, enviadaEn, estado.version]);

  const opciones = useMemo(
    () => (seleccion ? consultas.opcionesTerritorio(vista, vista.yo, seleccion) : null),
    [consultas, vista, seleccion],
  );
  const destinos = useMemo(() => {
    if (orden?.tipo === 'mover') return new Set(opciones?.mover.destinos);
    if (orden?.tipo === 'atacar')
      return new Set(opciones?.atacar.destinos.filter((d) => !d.motivo).map((d) => d.territorio));
    return new Set<TerritorioId>();
  }, [orden?.tipo, opciones]);
  // La vista puede cambiar con un formulario abierto: solo vale lo que aún se pueda hacer.
  const ordenVigente: Orden | null =
    orden && opciones && !opciones[orden.tipo].motivo
      ? { ...orden, destino: orden.destino && destinos.has(orden.destino) ? orden.destino : null }
      : null;

  const elegir = (id: TerritorioId) => {
    setPestana('territorio');
    if (ordenVigente && id !== seleccion && destinos.has(id)) {
      setOrden({ ...ordenVigente, destino: id });
      if (estrecha) panel.current?.scrollIntoView({ block: 'start' });
      return;
    }
    setSeleccion(id);
    setOrden(null);
  };

  const enviar = (accion: Accion) => {
    if (cliente.accion(accion)) setEnviadaEn(estado.version);
  };

  const ultimoCombate = estado.cronica.findLast(
    ({ evento }) => evento.tipo === 'combate' && evento.informe.atacante === vista.yo,
  );
  const informe =
    ultimoCombate?.evento.tipo === 'combate' && ultimoCombate.id > informeVisto
      ? ultimoCombate.evento.informe
      : null;
  const ultima = estado.cronica
    .map(({ evento }) => textoEvento(evento, vista))
    .findLast((texto) => texto !== null);
  const recibidas = vista.propuestas.filter((p) => p.para === vista.yo).length;

  const moverPestana = (e: KeyboardEvent) => {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const siguiente =
      PESTANAS[(PESTANAS.indexOf(pestana) + paso + PESTANAS.length) % PESTANAS.length]!;
    setPestana(siguiente);
    document.getElementById(`${base}-${siguiente}`)?.focus();
  };

  return (
    <>
      <Cabecera
        vista={vista}
        finTurnoMs={estado.finTurnoMs}
        desfaseMs={estado.desfaseMs}
        ocupado={ocupado}
        alTerminar={() => enviar({ tipo: 'terminarTurno' })}
      />
      <main className="mx-auto grid max-w-[1500px] lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:gap-5 lg:p-4">
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          {yo?.eliminado && (
            <p className="border border-tinta bg-papel-2 px-3 py-2 lg:mb-2">
              <b>Te has quedado sin territorios.</b> Puedes seguir mirando la partida hasta el final.
            </p>
          )}
          <Marcador vista={vista} sala={estado.sala} />
          <div className="lg:mt-3">
            <Mapa
              vista={vista}
              seleccion={seleccion}
              destinos={ordenVigente ? destinos : undefined}
              destino={ordenVigente?.destino ?? null}
              alElegir={elegir}
            />
          </div>
          <p
            aria-live="polite"
            className="min-h-9 border-b border-tinta bg-papel px-3 py-1.5 leading-snug lg:border-none lg:px-1"
          >
            {ultima}
          </p>
        </div>

        <div
          ref={panel}
          className="min-w-0 scroll-mt-28 lg:border lg:border-tinta lg:bg-papel"
        >
          <div role="tablist" aria-label="Información" className="grid grid-cols-3 border-b border-tinta">
            {PESTANAS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                id={`${base}-${p}`}
                aria-selected={p === pestana}
                aria-controls={`${base}-panel`}
                tabIndex={p === pestana ? 0 : -1}
                onClick={() => setPestana(p)}
                onKeyDown={moverPestana}
                className="min-h-12 border-linea px-1 font-bold text-tinta-2 not-first:border-l hover:bg-papel-2 aria-selected:bg-papel-2 aria-selected:text-tinta aria-selected:shadow-[inset_0_-4px_0_var(--color-magenta)]"
              >
                {TITULO[p]}
                {p === 'pactos' && recibidas > 0 && (
                  <span className="ml-1.5 rounded-full bg-magenta px-2 text-papel">
                    {recibidas}
                    <span className="sr-only"> por responder</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`${base}-panel`}
            aria-labelledby={`${base}-${pestana}`}
            className="px-3 pt-3 pb-24 lg:px-4 lg:pb-4"
          >
            {pestana === 'territorio' && (
              <>
                {informe && (
                  <Informe
                    informe={informe}
                    alCerrar={() => setInformeVisto(ultimoCombate?.id ?? 0)}
                  />
                )}
                {seleccion && opciones ? (
                  <PanelTerritorio
                    vista={vista}
                    id={seleccion}
                    opciones={opciones}
                    orden={ordenVigente}
                    alOrdenar={setOrden}
                    alAtacarDesde={(origen, destino) => {
                      setSeleccion(origen);
                      setOrden({ tipo: 'atacar', destino, cantidad: null });
                    }}
                    alEnviar={enviar}
                    ocupado={ocupado}
                  />
                ) : (
                  <p>Elige un territorio en el mapa para ver cómo está y qué puedes hacer.</p>
                )}
              </>
            )}
            {pestana === 'pactos' && (
              <Pactos
                vista={vista}
                alOperar={(operacion) => cliente.diplomacia(operacion)}
                alDecir={(tipo, destino) => cliente.mensajeRapido(tipo, destino)}
                ocupado={sinConexion || estado.pendiente.diplomacia !== null}
                sinConexion={sinConexion}
              />
            )}
            {pestana === 'cronica' && <Cronica entradas={estado.cronica} vista={vista} />}
          </div>
        </div>
      </main>
    </>
  );
}

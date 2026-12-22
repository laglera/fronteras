import {
  MAPA,
  TERRITORIO_IDS,
  type Accion,
  type OperacionDiplomatica,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlto, usePantallaEstrecha } from '../ganchos';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import type { ControlMapa } from '../mapa/camara';
import type { Resaltado } from '../mapa/Capas';
import { TERRITORIOS } from '../mapa/datos';
import { Mapamundi } from '../mapa/Mapamundi';
import { useConsultas } from '../motor/consultas';
import { Ausencia, Aviso, AvisoTraicion, SinConexion } from '../partida/Avisos';
import { BarraInferior } from '../partida/BarraInferior';
import { BarraSuperior } from '../partida/BarraSuperior';
import { Calculo } from '../partida/Calculo';
import { Cronica } from '../partida/Cronica';
import { FichaTerritorio } from '../partida/FichaTerritorio';
import { IconoCerrar } from '../partida/Iconos';
import { Informe } from '../partida/Informe';
import { Marcador } from '../partida/Marcador';
import { TITULO_ORDEN, type Orden } from '../partida/orden';
import { OrdenEnCurso } from '../partida/Ordenes';
import { PanelLateral } from '../partida/PanelLateral';
import { Pactos } from '../partida/Pactos';
import { Fila, Mensaje } from '../partida/Piezas';
import { PropuestaRecibida } from '../partida/Propuestas';
import { jugadaDe, ordenesAjenas } from '../partida/seguimiento';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { conSigno, textoEvento } from '../textos';

type Panel = 'pactos' | 'marcador' | 'cronica' | 'calculo';
const TITULO_PANEL: Record<Panel, string> = {
  pactos: 'Pactos',
  marcador: 'Marcador',
  cronica: 'Crónica',
  calculo: 'Cálculo del ataque',
};

/** Tras un gesto, durante este tiempo el mapa no se mueve solo para seguir a los demás. */
const RESPETO_GESTO_MS = 6_000;
const SIN_DESTINOS: ReadonlySet<TerritorioId> = new Set();

interface Props {
  cliente: ClientePartida;
  estado: EstadoCliente;
  vista: VistaPartida;
}

export function Partida({ cliente, estado, vista }: Props) {
  const consultas = useConsultas();
  const estrecha = usePantallaEstrecha();
  const cabecera = useRef<HTMLElement>(null);
  const pie = useRef<HTMLElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  const mapa = useRef<ControlMapa>(null);
  const arriba = useAlto(cabecera, 60);
  const abajo = useAlto(pie, 146);

  const yo = jugadorDe(vista, vista.yo);
  const activo = jugadorDe(vista, vista.turno.jugadorId);
  const mio = vista.turno.jugadorId === vista.yo;

  const [seleccion, setSeleccion] = useState<TerritorioId | null>(null);
  const [orden, setOrden] = useState<Orden | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [informeVisto, setInformeVisto] = useState(() => estado.cronica.at(-1)?.id ?? 0);

  const sinConexion = estado.conexion !== 'conectado';
  const accionPendiente = estado.pendiente.accion !== null;
  const ocupado = sinConexion || accionPendiente;

  // Una orden aplicada se cierra. Tras un ataque se deja sitio a su resultado.
  const cumplidas = useRef(estado.cumplidas);
  useEffect(() => {
    if (cumplidas.current === estado.cumplidas) return;
    cumplidas.current = estado.cumplidas;
    if (orden?.tipo === 'atacar') setSeleccion(null);
    setOrden(null);
  }, [estado.cumplidas, orden?.tipo]);

  // Al cambiar de turno, la barra vuelve a contar qué está pasando.
  useEffect(() => {
    setSeleccion(null);
    setOrden(null);
  }, [mio]);

  const opciones = useMemo(
    () => (seleccion ? consultas.opcionesTerritorio(vista, vista.yo, seleccion) : null),
    [consultas, vista, seleccion],
  );
  const posibles = useMemo(() => {
    if (orden?.tipo === 'mover') return new Set(opciones?.mover.destinos);
    if (orden?.tipo === 'atacar')
      return new Set(opciones?.atacar.destinos.filter((d) => !d.motivo).map((d) => d.territorio));
    return SIN_DESTINOS;
  }, [orden?.tipo, opciones]);
  // La vista puede cambiar con una orden a medias: solo vale lo que aún se pueda hacer.
  const ordenVigente: Orden | null =
    orden && opciones && !opciones[orden.tipo].motivo
      ? {
          ...orden,
          destino: orden.destino && posibles.has(orden.destino) ? orden.destino : null,
        }
      : null;
  const destino = ordenVigente?.destino ?? null;
  const resaltado = useMemo<Resaltado>(
    () => ({ origen: seleccion, destino, posibles }),
    [seleccion, destino, posibles],
  );

  const elegir = (id: TerritorioId) => {
    if (ordenVigente && id !== seleccion && posibles.has(id)) {
      setOrden({ ...ordenVigente, destino: id, cantidad: null });
      return;
    }
    setInformeVisto(estado.cronica.at(-1)?.id ?? 0);
    setOrden(null);
    setSeleccion(id === seleccion && !ordenVigente ? null : id);
  };

  const negociar = {
    ocupado: sinConexion || estado.pendiente.diplomacia !== null,
    alOperar: (operacion: OperacionDiplomatica) => void cliente.diplomacia(operacion),
  };
  const recibidas = vista.propuestas.filter((p) => p.para === vista.yo).length;
  const enviar = (accion: Accion) => void cliente.accion(accion);

  // ---------- Lo que hacen los demás ----------

  const ajenas = ordenesAjenas(estado.cronica, vista);
  const ultimaAjena = ajenas.at(-1);
  const jugada = useMemo(() => (ultimaAjena ? jugadaDe(ultimaAjena.evento) : null), [ultimaAjena]);
  useEffect(() => {
    if (!jugada || !mapa.current) return;
    if (Date.now() - mapa.current.ultimoGesto() < RESPETO_GESTO_MS) return;
    mapa.current.asegurar(
      [jugada.destino, jugada.origen ?? jugada.destino].map((id) => TERRITORIOS[id].etiqueta),
    );
  }, [jugada]);

  // En un móvil no cabe el mundo: al llegar mi turno, el mapa vuelve a mis territorios.
  const vistaRef = useRef(vista);
  useEffect(() => {
    vistaRef.current = vista;
  });
  const estabaEnMiTurno = useRef(mio);
  useEffect(() => {
    if (estabaEnMiTurno.current === mio) return;
    estabaEnMiTurno.current = mio;
    if (!estrecha || !mio || !mapa.current) return;
    if (Date.now() - mapa.current.ultimoGesto() < RESPETO_GESTO_MS) return;
    const { territorios, yo: jugadorId } = vistaRef.current;
    const mios = TERRITORIO_IDS.filter((id) => territorios[id].dueno === jugadorId);
    if (mios.length) mapa.current.centrar(mios.map((id) => TERRITORIOS[id].etiqueta));
  }, [mio, estrecha]);

  // En un móvil, la hoja puede tapar lo que se acaba de elegir.
  useEffect(() => {
    if (!estrecha || !seleccion) return;
    mapa.current?.asegurar([seleccion, destino ?? seleccion].map((id) => TERRITORIOS[id].etiqueta));
  }, [estrecha, seleccion, destino, abajo]);

  // ---------- Teclado ----------

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
      if (panel) setPanel(null);
      else if (orden) setOrden(null);
      else setSeleccion(null);
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [panel, orden]);

  // Al dar un paso desaparece el botón pulsado: el foco pasa al panel en vez de perderse.
  const paso = `${seleccion}-${ordenVigente?.tipo}-${destino}`;
  useEffect(() => {
    if (document.activeElement === document.body) contenido.current?.focus({ preventScroll: true });
  }, [paso]);

  const ultimoCombate = estado.cronica.findLast(
    ({ evento }) => evento.tipo === 'combate' && evento.informe.atacante === vista.yo,
  );
  const informe =
    mio && ultimoCombate?.evento.tipo === 'combate' && ultimoCombate.id > informeVisto
      ? ultimoCombate.evento.informe
      : null;
  const ultimoTexto = estado.cronica
    .map(({ evento }) => textoEvento(evento, vista))
    .findLast((texto) => texto !== null);

  const calculo =
    panel === 'calculo' && seleccion && destino && ordenVigente?.tipo === 'atacar' && opciones
      ? consultas.vistaPreviaCombate(vista, vista.yo, {
          origen: seleccion,
          destino,
          tropas: Math.min(ordenVigente.cantidad ?? Infinity, opciones.atacar.maximo),
        })
      : null;
  const panelAbierto = panel === 'calculo' && !calculo?.ok ? null : panel;
  const cerrarPanel = useCallback(() => setPanel(null), []);

  return (
    <main className="relative h-dvh overflow-hidden">
      <BarraSuperior
        ref={cabecera}
        vista={vista}
        sala={estado.sala}
        finTurnoMs={estado.finTurnoMs}
        desfaseMs={estado.desfaseMs}
        alAbrirMarcador={() => setPanel(panel === 'marcador' ? null : 'marcador')}
      />
      <Mapamundi
        vista={vista}
        seleccion={seleccion}
        resaltado={resaltado}
        jugada={jugada}
        alElegir={elegir}
        arriba={arriba}
        abajo={abajo}
        control={mapa}
      />

      <div
        className="pointer-events-none absolute inset-x-0 z-20 grid grid-cols-[1fr_minmax(0,35rem)_1fr] items-start gap-2 px-6 pt-5 estrecha:grid-cols-1 estrecha:px-3 estrecha:pt-16"
        style={{ top: arriba }}
      >
        <div className="grid gap-2 ancha:col-start-2">
          <SinConexion estado={estado} />
          {!yo?.eliminado && <Ausencia estado={estado} cliente={cliente} />}
          <Aviso estado={estado} cliente={cliente} />
          <AvisoTraicion cronica={estado.cronica} vista={vista} />
          {yo?.eliminado && (
            <p className="rounded-[6px] bg-noche px-4 py-2.5 text-center">
              <b>Te has quedado sin territorios.</b> Puedes seguir mirando la partida.
            </p>
          )}
        </div>
        {panelAbierto !== 'pactos' && !(estrecha && seleccion) && (
          <div className="flex justify-end ancha:-ml-40">
            <PropuestaRecibida vista={vista} {...negociar} alVerPactos={() => setPanel('pactos')} />
          </div>
        )}
      </div>

      <div
        className="pointer-events-none absolute inset-x-0 z-10 flex items-end gap-3 pr-20 pl-6 estrecha:pr-18 estrecha:pl-3"
        style={{ bottom: abajo }}
      >
        {ordenVigente && seleccion && (
          <div className="pointer-events-auto flex shrink-0 items-center rounded-t-[6px] bg-noche pl-4 font-bold estrecha:hidden">
            {/* Con destino, la flecha y el botón ya dicen qué orden es: así no tapa Sudamérica. */}
            {!destino && `${TITULO_ORDEN[ordenVigente.tipo]}: `}
            {MAPA[seleccion].nombre}
            {destino && ` → ${MAPA[destino].nombre}`}
            <BotonCancelar alPulsar={() => setOrden(null)} />
          </div>
        )}
        {ultimoTexto && (
          <button
            type="button"
            onClick={() => setPanel(panel === 'cronica' ? null : 'cronica')}
            className={`pointer-events-auto mb-3 flex min-h-11 min-w-0 items-center gap-2.5 rounded-[6px] bg-noche px-4 text-left hover:bg-noche-2 ${ordenVigente ? 'ancha:ml-auto' : ''}`}
          >
            <b className="shrink-0">Crónica</b>
            <span aria-live="polite" className="max-w-62 truncate text-niebla estrecha:sr-only">
              {ultimoTexto}
            </span>
          </button>
        )}
      </div>

      <BarraInferior
        ref={pie}
        asunto={paso}
        fijos={
          <>
            <button
              type="button"
              className="boton min-h-11.5 px-2 text-lg"
              aria-expanded={panel === 'pactos'}
              onClick={() => setPanel(panel === 'pactos' ? null : 'pactos')}
            >
              Pactos
              {recibidas > 0 && (
                <span className="rounded-full bg-white px-2 text-base text-noche">
                  {recibidas}
                  <span className="sr-only"> por responder</span>
                </span>
              )}
            </button>
            {mio && (
              <button
                type="button"
                className="boton boton-claro min-h-11.5 px-2 text-lg"
                disabled={ocupado}
                onClick={() => enviar({ tipo: 'terminarTurno' })}
              >
                Terminar turno
              </button>
            )}
          </>
        }
      >
        <div ref={contenido} tabIndex={-1} className="focus:shadow-none focus:outline-none">
          {ordenVigente && seleccion && estrecha && (
            <div className="-mt-2 mb-1 flex items-center justify-between font-bold">
              <span className="min-w-0 truncate">
                {TITULO_ORDEN[ordenVigente.tipo]}: {MAPA[seleccion].nombre}
                {destino && ` → ${MAPA[destino].nombre}`}
              </span>
              <BotonCancelar alPulsar={() => setOrden(null)} />
            </div>
          )}
          {seleccion && opciones ? (
            ordenVigente ? (
              <OrdenEnCurso
                vista={vista}
                id={seleccion}
                opciones={opciones}
                orden={ordenVigente}
                alOrdenar={setOrden}
                alEnviar={enviar}
                alVerCalculo={() => setPanel('calculo')}
                ocupado={ocupado}
              />
            ) : (
              <FichaTerritorio
                vista={vista}
                id={seleccion}
                opciones={opciones}
                alOrdenar={setOrden}
                alAtacarDesde={(origen, objetivo) => {
                  setSeleccion(origen);
                  setOrden({
                    tipo: 'atacar',
                    destino: objetivo,
                    cantidad: null,
                  });
                }}
              />
            )
          ) : informe ? (
            <Informe informe={informe} alCerrar={() => setInformeVisto(ultimoCombate?.id ?? 0)} />
          ) : mio ? (
            <Fila>
              <Mensaje titulo="Elige un territorio">
                Toca uno tuyo para dar órdenes o uno ajeno para ver cómo está. Tu próximo turno
                empezará con {conSigno(yo?.prevision.oro ?? 0)} de oro y{' '}
                {conSigno(yo?.prevision.comida ?? 0)} de comida.
              </Mensaje>
            </Fila>
          ) : (
            <Fila>
              <Mensaje
                titulo={
                  (ultimaAjena && textoEvento(ultimaAjena.evento, vista)) ??
                  `${activo?.apodo ?? 'Otra persona'} está pensando`
                }
              >
                <span className="flex flex-wrap items-center gap-2">
                  {activo && <Simbolo asiento={activo.asiento} tamano={18} />}
                  <span>Juega {activo?.apodo}</span>
                  {activo?.esBot && <EtiquetaBot />}
                  {ajenas.length > 0 && (
                    <span className="pl-3">
                      {ajenas.length === 1 ? '1 orden' : `${ajenas.length} órdenes`} en este turno
                    </span>
                  )}
                </span>
              </Mensaje>
            </Fila>
          )}
        </div>
      </BarraInferior>

      {panelAbierto && (
        <PanelLateral
          key={panelAbierto}
          titulo={TITULO_PANEL[panelAbierto]}
          arriba={arriba}
          abajo={abajo}
          alCerrar={cerrarPanel}
        >
          {panelAbierto === 'pactos' && (
            <Pactos
              vista={vista}
              {...negociar}
              alDecir={(tipo, para) => cliente.mensajeRapido(tipo, para)}
              sinConexion={sinConexion}
            />
          )}
          {panelAbierto === 'marcador' && <Marcador vista={vista} />}
          {panelAbierto === 'cronica' && <Cronica entradas={estado.cronica} vista={vista} />}
          {panelAbierto === 'calculo' && calculo?.ok && destino && (
            <Calculo vista={vista} destino={destino} previa={calculo.previa} />
          )}
        </PanelLateral>
      )}
    </main>
  );
}

function BotonCancelar({ alPulsar }: { alPulsar: () => void }) {
  return (
    <button
      type="button"
      aria-label="Cancelar la orden"
      onClick={alPulsar}
      className="ml-1 grid size-11 place-items-center rounded-[6px] hover:bg-noche-3 focus-visible:-outline-offset-4"
    >
      <IconoCerrar />
    </button>
  );
}

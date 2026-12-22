import type { OperacionDiplomatica, TerritorioId, VistaPartida } from '@fronteras/shared';
import { MAPA, TERRITORIO_IDS } from '@fronteras/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlto, usePantallaEstrecha } from '../ganchos';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import type { ControlMapa } from '../mapa/camara';
import { TERRITORIOS } from '../mapa/datos';
import { Mapamundi, type Notas } from '../mapa/Mapamundi';
import { useConsultas } from '../motor/consultas';
import { Ausencia, Aviso, AvisoTraicion, SinConexion } from '../partida/Avisos';
import { BarraInferior } from '../partida/BarraInferior';
import { BarraSuperior } from '../partida/BarraSuperior';
import { BarraTurno, Ficha } from '../partida/BarraTurno';
import { ComoSeJuega } from '../partida/ComoSeJuega';
import { Cronica } from '../partida/Cronica';
import { Detalles } from '../partida/Detalles';
import { enfoqueDe, significado } from '../partida/guia';
import { Marcador } from '../partida/Marcador';
import { PanelLateral } from '../partida/PanelLateral';
import { Pactos } from '../partida/Pactos';
import { problemasPropios } from '../partida/problemas';
import { etiquetasDesde, objetivosDe } from '../partida/pronostico';
import { AVISOS, darPorVisto, repetirAvisos, useAvisoVisto } from '../partida/primeraVez';
import { PropuestaRecibida } from '../partida/Propuestas';
import { IconoCronica } from '../partida/Iconos';
import { jugadaDe, ordenesAjenas, resultadoDe, resumenDe } from '../partida/seguimiento';
import { useTurno } from '../partida/useTurno';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { textoEvento } from '../textos';

type Panel = 'pactos' | 'marcador' | 'cronica' | 'detalles' | 'ayuda';

/** Tras un gesto, durante este tiempo el mapa no se mueve solo para seguir a los demás. */
const RESPETO_GESTO_MS = 6_000;
/** Cuánto se enseña el resultado de un ataque si no se toca nada. */
const RESULTADO_MS = 7_000;
/** Lo que tarda el mapa en volver a los demás territorios: menos, se movería bajo el dedo. */
const PAUSA_MAPA_MS = 400;
/** El toque que cierra el resultado no puede ser el final de un doble clic en «Atacar». */
const RESULTADO_MINIMO_MS = 600;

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
  const texto = useRef<HTMLDivElement>(null);
  const mapa = useRef<ControlMapa>(null);
  const arriba = useAlto(cabecera, 60);
  const abajo = useAlto(pie, 148);

  const yo = jugadorDe(vista, vista.yo);
  const activo = jugadorDe(vista, vista.turno.jugadorId);
  const turno = useTurno(cliente, estado, vista);
  const { mio, paso, foco, cantidad, elegir, retroceder } = turno;
  const { origen, destino, mirado } = foco;
  const elegido = mirado ?? destino ?? origen;
  const [panel, setPanel] = useState<Panel | null>(null);
  // La ficha es de lo que se estaba mirando: con otra orden, o sin nada elegido, se cierra.
  const orden = `${paso}-${origen}-${destino}`;
  const [ordenAnterior, setOrdenAnterior] = useState(orden);
  if (ordenAnterior !== orden) setOrdenAnterior(orden);
  if (panel === 'detalles' && (ordenAnterior !== orden || !elegido)) setPanel(null);
  const alternar = (p: Panel) => setPanel(panel === p ? null : p);

  /** Es mi turno, pero lo juega un bot. */
  const relevado = !mio && vista.turno.jugadorId === vista.yo;
  const sinConexion = estado.conexion !== 'conectado';
  const negociar = {
    ocupado: sinConexion || estado.pendiente.diplomacia !== null,
    alOperar: (operacion: OperacionDiplomatica) => void cliente.diplomacia(operacion),
  };
  const recibidas = vista.propuestas.filter((p) => p.para === vista.yo).length;

  // ---------- Lo que se destaca en el mapa ----------

  const { opciones, borrador, libres, maximo, prevista } = turno;
  const enfoque = useMemo(
    () => enfoqueDe({ mio, paso, opciones, borrador, libres, foco: { origen, destino, mirado } }),
    [mio, paso, opciones, borrador, libres, origen, destino, mirado],
  );
  // El aviso de la primera vez se va al hacer lo que dice; si se está mirando otra cosa, espera.
  const avisoVisto = useAvisoVisto(paso);
  const avisado = mio && !avisoVisto;
  const hecho = paso === 'reclutar' ? turno.marcadas > 0 : origen !== null || destino !== null;
  const antes = useRef({ paso, avisado, hecho });
  useEffect(() => {
    const previo = antes.current;
    antes.current = { paso, avisado, hecho };
    if (!mio || !previo.avisado) return;
    // También cuenta como visto si se pasa al siguiente paso sin hacerlo.
    if (previo.paso !== paso || (hecho && !previo.hecho)) darPorVisto(previo.paso);
  }, [mio, paso, avisado, hecho]);
  const conAviso = avisado && !hecho && !mirado && panel === null;
  const notas = useMemo<Notas>(
    () => ({
      refuerzos: borrador,
      alertas: problemasPropios(prevista),
      aviso: conAviso ? { ...AVISOS[paso], alCerrar: () => darPorVisto(paso) } : undefined,
      activo: significado({ paso, foco: { origen, destino, mirado } }),
      etiquetas:
        mio && paso === 'atacar' && origen && !destino
          ? etiquetasDesde(consultas, vista, origen, maximo, [...enfoque.activos])
          : // Al reclutar ya se ve para qué servirán las tropas, contando las marcadas.
            mio && paso === 'reclutar' && mirado && opciones.has(mirado)
            ? objetivosDe(consultas, prevista, mirado)
            : undefined,
    }),
    [borrador, prevista, opciones, vista, mio, paso, origen, destino, mirado, consultas, maximo, enfoque, conAviso],
  );
  const previa = useMemo(() => {
    if (paso !== 'atacar' || !origen || !destino) return null;
    const c = consultas.vistaPreviaCombate(vista, vista.yo, { origen, destino, tropas: cantidad });
    return c.ok ? c.previa : null;
  }, [consultas, vista, paso, origen, destino, cantidad]);

  // ---------- Resultado de mi último ataque ----------

  const [visto, setVisto] = useState(() => estado.cronica.at(-1)?.id ?? 0);
  const ultimoCombate = estado.cronica.findLast(
    ({ evento }) => evento.tipo === 'combate' && evento.informe.atacante === vista.yo,
  );
  // De lo que hace el bot que juega por mí ya informa la barra.
  if (relevado && ultimoCombate && ultimoCombate.id > visto) setVisto(ultimoCombate.id);
  const combateNuevo =
    mio && paso === 'atacar' && ultimoCombate && ultimoCombate.id > visto ? ultimoCombate : null;
  const resultado = useMemo(
    () =>
      combateNuevo?.evento.tipo === 'combate' ? resultadoDe(combateNuevo.evento.informe) : null,
    [combateNuevo],
  );
  const combateId = combateNuevo?.id;
  useEffect(() => {
    if (combateId === undefined) return;
    const desde = Date.now();
    const cerrar = () => setVisto(combateId);
    const alTocar = () => Date.now() - desde > RESULTADO_MINIMO_MS && cerrar();
    const espera = setTimeout(cerrar, RESULTADO_MS);
    window.addEventListener('pointerdown', alTocar);
    window.addEventListener('keydown', alTocar);
    return () => {
      clearTimeout(espera);
      window.removeEventListener('pointerdown', alTocar);
      window.removeEventListener('keydown', alTocar);
    };
  }, [combateId]);

  // ---------- Lo que hacen los demás ----------

  const momento = `${paso}-${origen}-${destino}-${mirado}`;
  const { numero } = vista.turno;
  // Al empezar mi turno se cuenta lo que me ha pasado, hasta que toco algo.
  const resumenPosible = useMemo(
    () => (mio ? resumenDe(estado.cronica, vista) : null),
    [mio, estado.cronica, vista],
  );
  const [comienzo, setComienzo] = useState<{ numero: number; momento: string | null }>({
    numero,
    momento,
  });
  if (comienzo.numero !== numero) setComienzo({ numero, momento });
  else if (comienzo.momento !== null && comienzo.momento !== momento)
    setComienzo({ numero, momento: null });
  const resumen = comienzo.momento === momento ? resumenPosible : null;

  const ajenas = ordenesAjenas(estado.cronica, vista, mio);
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

  // Lo que hay que mirar para seguir debe estar a la vista. Solo se comprueba al cambiar lo
  // elegido, para no llevarse el mapa de las manos de quien lo está moviendo.
  const aLaVista = useRef<readonly TerritorioId[]>([]);
  useEffect(() => {
    aLaVista.current = [
      ...(paso === 'reclutar' || mirado ? [] : enfoque.activos),
      // Lo que se toca al reclutar ya se ve, y se toca varias veces: el mapa se queda quieto.
      ...[origen, destino, paso === 'reclutar' && mio ? null : mirado, resultado?.territorio].filter(
        (id) => id != null,
      ),
    ];
  });
  const ordenando = origen !== null || destino !== null;
  useEffect(() => {
    const encuadrar = () => {
      const puntos = aLaVista.current.map((id) => TERRITORIOS[id].etiqueta);
      if (!puntos.length || !mapa.current) return;
      const tranquilo = Date.now() - mapa.current.ultimoGesto() > RESPETO_GESTO_MS;
      if (estrecha && ordenando && tranquilo) mapa.current.acercarse(puntos);
      else if (elegido || tranquilo) mapa.current.asegurar(puntos);
    };
    if (elegido) return encuadrar();
    const espera = setTimeout(encuadrar, PAUSA_MAPA_MS);
    // Quien ya está tocando ha elegido con el mapa como está.
    const dejar = () => clearTimeout(espera);
    window.addEventListener('pointerdown', dejar);
    return () => {
      dejar();
      window.removeEventListener('pointerdown', dejar);
    };
    // Que se vaya el resultado de un ataque, o que cambie la barra, no mueve el mapa.
  }, [momento, elegido, ordenando, estrecha]);

  // ---------- Teclado ----------

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
      if (panel) setPanel(null);
      else if (!retroceder() && conAviso) darPorVisto(paso);
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  // Si al dar un paso desaparece el botón pulsado, el foco pasa a la frase en vez de perderse.
  useEffect(() => {
    if (document.activeElement === document.body) texto.current?.focus({ preventScroll: true });
  }, [momento]);

  const ultimoTexto = estado.cronica
    .map(({ evento }) => textoEvento(evento, vista))
    .findLast((t) => t !== null);
  const cerrarPanel = useCallback(() => setPanel(null), []);
  const titulosPanel: Record<Panel, string> = {
    pactos: 'Pactos',
    marcador: 'Marcador',
    cronica: 'Crónica',
    ayuda: 'Cómo se juega',
    detalles: elegido ? MAPA[elegido].nombre : '',
  };

  /** En un móvil, con una propuesta pendiente, su botón va arriba a la derecha. */
  const botonPropuesta = estrecha && mio && recibidas > 0;
  const sobre = (botonPropuesta ? 56 : 0) + (resumen ? 76 : 0);

  const masDetalles = (
    <button
      type="button"
      className="boton boton-orden"
      aria-expanded={panel === 'detalles'}
      onClick={() => alternar('detalles')}
    >
      Más detalles
    </button>
  );
  const botonPactos = (
    <button
      type="button"
      className="boton px-2 text-[17px] estrecha:gap-1 estrecha:px-1 estrecha:text-[15px]"
      aria-expanded={panel === 'pactos'}
      onClick={() => alternar('pactos')}
    >
      Pactos
      {recibidas > 0 && (
        <span className="rounded-full bg-white px-2 text-base text-noche estrecha:px-1.5 estrecha:text-sm">
          {recibidas}
          <span className="sr-only"> por responder</span>
        </span>
      )}
    </button>
  );

  return (
    <main className="relative h-dvh overflow-hidden">
      <BarraSuperior
        ref={cabecera}
        vista={prevista}
        sala={estado.sala}
        finTurnoMs={estado.finTurnoMs}
        desfaseMs={estado.desfaseMs}
        alAbrirMarcador={() => alternar('marcador')}
      />
      <Mapamundi
        vista={vista}
        seleccion={elegido}
        enfoque={enfoque}
        notas={notas}
        resultado={resultado}
        jugada={jugada}
        sobre={sobre}
        alElegir={elegir}
        arriba={arriba}
        abajo={abajo}
        control={mapa}
      />

      <div
        className={`pointer-events-none absolute inset-x-0 z-20 grid grid-cols-[1fr_minmax(0,35rem)_1fr] items-start gap-2 px-6 pt-5 estrecha:grid-cols-1 estrecha:px-3 ${botonPropuesta ? 'estrecha:pt-16' : 'estrecha:pt-3'}`}
        style={{ top: arriba }}
      >
        <div className="grid gap-2 ancha:col-start-2">
          <div role="status">
            {resumen && (
              <p className="surgir rounded-[6px] bg-noche px-4 py-2 text-center text-[17px] leading-snug estrecha:px-3 estrecha:text-left estrecha:text-[15px]">
                <span className="sr-only">Desde tu turno anterior: </span>
                {resumen}
              </p>
            )}
          </div>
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
        {panel !== 'pactos' && !(estrecha && (mio || elegido)) && (
          <div className="flex justify-end ancha:-ml-40">
            <PropuestaRecibida vista={vista} {...negociar} alVerPactos={() => setPanel('pactos')} />
          </div>
        )}
      </div>

      {/* En un móvil, la propuesta entera taparía lo que hay que tocar. */}
      {botonPropuesta && (
        <button
          type="button"
          className="boton boton-claro absolute right-3 z-10 max-w-44 px-3"
          style={{ top: arriba + 12 }}
          onClick={() => setPanel('pactos')}
        >
          <span className="truncate">
            {recibidas === 1 ? 'Propuesta de pacto' : `${recibidas} propuestas`}
          </span>
        </button>
      )}

      <div
        className="pointer-events-none absolute inset-x-0 z-10 flex items-end gap-3 pr-20 pl-6 estrecha:gap-2 estrecha:pl-3"
        style={{ bottom: abajo }}
      >
        {ultimoTexto && (
          <button
            type="button"
            onClick={() => alternar('cronica')}
            className="pointer-events-auto mb-3 flex min-h-11 min-w-0 items-center gap-2.5 rounded-[6px] bg-noche px-4 text-left hover:bg-noche-2 estrecha:w-11 estrecha:justify-center estrecha:px-0"
          >
            {estrecha && <IconoCronica />}
            <b className="shrink-0 estrecha:sr-only">Crónica</b>
            <span aria-live="polite" className="max-w-62 truncate text-niebla estrecha:sr-only">
              {ultimoTexto}
            </span>
          </button>
        )}
        <button
          type="button"
          aria-label="Cómo se juega"
          aria-expanded={panel === 'ayuda'}
          onClick={() => alternar('ayuda')}
          className="boton pointer-events-auto mb-3 shrink-0 bg-noche px-4 estrecha:w-11 estrecha:px-0"
        >
          <span className="estrecha:hidden">Cómo se juega</span>
          <span className="hidden text-2xl estrecha:inline">?</span>
        </button>
      </div>

      {mio ? (
        <BarraTurno
          ref={pie}
          textoRef={texto}
          vista={vista}
          turno={turno}
          previa={previa}
          pactos={botonPactos}
          masDetalles={masDetalles}
          alVerPactos={() => setPanel('pactos')}
        />
      ) : (
        <BarraInferior
          ref={pie}
          textoRef={texto}
          titulo={
            mirado
              ? MAPA[mirado].nombre
              : ((ultimaAjena && textoEvento(ultimaAjena.evento, vista)) ??
                (relevado ? 'Un bot juega tu turno' : `${activo?.apodo ?? 'Otra persona'} está pensando`))
          }
          detalle={
            mirado ? (
              <Ficha vista={vista} id={mirado} />
            ) : (
              <span className={turno.nota ? 'text-ocaso' : ''}>
                {turno.nota ??
                  (relevado
                    ? 'Pulsa «Volver a jugar» para seguir tú.'
                    : 'Mientras tanto puedes mirar el mapa y negociar.')}
              </span>
            )
          }
          pasos={
            <p className="flex min-h-9 items-center gap-2 text-[17px] estrecha:min-h-11">
              {activo && <Simbolo asiento={activo.asiento} tamano={18} />}
              <span className="truncate">
                {relevado ? 'Juega un bot por ti' : `Juega ${activo?.apodo}`}
              </span>
              {activo?.esBot && <EtiquetaBot />}
            </p>
          }
          contexto={mirado && masDetalles}
          pactos={botonPactos}
        />
      )}

      {panel && (
        <PanelLateral
          key={panel}
          titulo={titulosPanel[panel]}
          arriba={arriba}
          abajo={abajo}
          alCerrar={cerrarPanel}
        >
          {panel === 'pactos' && (
            <Pactos
              vista={vista}
              {...negociar}
              alDecir={(tipo, para) => cliente.mensajeRapido(tipo, para)}
              sinConexion={sinConexion}
            />
          )}
          {panel === 'marcador' && <Marcador vista={vista} />}
          {panel === 'cronica' && <Cronica entradas={estado.cronica} vista={vista} />}
          {panel === 'ayuda' && (
            <ComoSeJuega
              alRepetir={() => {
                repetirAvisos();
                cerrarPanel();
              }}
            />
          )}
          {panel === 'detalles' && elegido && (
            <Detalles vista={prevista} id={elegido} previa={previa} />
          )}
        </PanelLateral>
      )}
    </main>
  );
}

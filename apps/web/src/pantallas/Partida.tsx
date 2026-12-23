import type { OperacionDiplomatica, TerritorioId, VistaPartida } from '@fronteras/shared';
import { MAPA } from '@fronteras/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlto, usePantallaEstrecha } from '../ganchos';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import type { ControlMapa } from '../mapa/camara';
import { TERRITORIOS } from '../mapa/datos';
import { Mapamundi, type Notas } from '../mapa/Mapamundi';
import { useConsultas } from '../motor/consultas';
import {
  Ausencia,
  Aviso,
  AvisoTraicion,
  SinConexion,
  TraicionRecogida,
  useTraicion,
} from '../partida/Avisos';
import { BarraInferior } from '../partida/BarraInferior';
import { BarraSuperior } from '../partida/BarraSuperior';
import { BarraTurno } from '../partida/BarraTurno';
import { ComoSeJuega } from '../partida/ComoSeJuega';
import { Cronica } from '../partida/Cronica';
import { Detalles } from '../partida/Detalles';
import { Ficha } from '../partida/Ficha';
import { enfoqueDe, significado } from '../partida/guia';
import { Marcador } from '../partida/Marcador';
import { planesDesde } from '../partida/ordenes';
import { PanelLateral } from '../partida/PanelLateral';
import { Pactos } from '../partida/Pactos';
import { problemasPropios } from '../partida/problemas';
import { etiquetasDe } from '../partida/pronostico';
import { AVISO, darPorVisto, repetirAviso, useAvisoVisto } from '../partida/primeraVez';
import { PropuestaRecibida } from '../partida/Propuestas';
import { IconoCronica } from '../partida/Iconos';
import { jugadaDe, ordenesAjenas, resultadoDe, resumenDe } from '../partida/seguimiento';
import { Tarjeta, territorioDe } from '../partida/Tarjeta';
import { useTurno } from '../partida/useTurno';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { textoEvento } from '../textos';

type Panel = 'pactos' | 'marcador' | 'cronica' | 'detalles' | 'ayuda';

/** Tras un gesto, durante este tiempo el mapa no se mueve solo para seguir a los demás. */
const RESPETO_GESTO_MS = 6_000;
/** Cuánto se enseña el resultado de un ataque si no se toca nada. */
const RESULTADO_MS = 7_000;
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
  const { mio, orden, elegido, opciones, alcanzables, elegir, retroceder } = turno;
  const enTarjeta = orden && territorioDe(orden);
  const [panel, setPanel] = useState<Panel | null>(null);
  // Cambia con cada cosa que se elige. La ficha es de lo que se estaba mirando: entonces se cierra.
  const momento = `${orden?.tipo}-${elegido}-${orden?.tipo === 'atacar' ? orden.plan.origen : ''}`;
  const [momentoAnterior, setMomentoAnterior] = useState(momento);
  if (momentoAnterior !== momento) setMomentoAnterior(momento);
  if (panel === 'detalles' && (momentoAnterior !== momento || !elegido)) setPanel(null);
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

  const enfoque = useMemo(
    () => enfoqueDe({ mio, orden, elegido, opciones, alcanzables }),
    [mio, orden, elegido, opciones, alcanzables],
  );
  // El aviso de la primera vez se va al hacer lo que dice, o al terminar el turno sin hacerlo.
  const avisoVisto = useAvisoVisto();
  const avisado = mio && !avisoVisto;
  const antes = useRef({ avisado, mio });
  useEffect(() => {
    const previo = antes.current;
    antes.current = { avisado, mio };
    if (previo.avisado && (elegido || !mio)) darPorVisto();
  }, [mio, avisado, elegido]);
  const conAviso = avisado && !elegido && panel === null;
  const notas = useMemo<Notas>(
    () => ({
      alertas: problemasPropios(vista),
      aviso: conAviso ? { ...AVISO, alCerrar: darPorVisto } : undefined,
      activo: significado(orden),
      etiquetas:
        orden?.tipo === 'propio'
          ? etiquetasDe(planesDesde(consultas, vista, opciones, orden.id))
          : undefined,
    }),
    [consultas, vista, opciones, orden, conAviso],
  );
  const plan = orden?.tipo === 'atacar' ? orden.plan : null;
  const cantidad = Math.max(1, turno.cantidad);
  const previa = useMemo(() => {
    if (!plan?.libres) return null;
    const { origen, destino } = plan;
    const c = consultas.vistaPreviaCombate(vista, vista.yo, { origen, destino, tropas: cantidad });
    return c.ok ? c.previa : null;
  }, [consultas, vista, plan, cantidad]);

  // ---------- Resultado de mi último ataque ----------

  const [visto, setVisto] = useState(() => estado.cronica.at(-1)?.id ?? 0);
  const ultimoCombate = estado.cronica.findLast(
    ({ evento }) => evento.tipo === 'combate' && evento.informe.atacante === vista.yo,
  );
  // De lo que hace el bot que juega por mí ya informa la barra.
  if (relevado && ultimoCombate && ultimoCombate.id > visto) setVisto(ultimoCombate.id);
  const combateNuevo =
    mio && ultimoCombate && ultimoCombate.id > visto ? ultimoCombate : null;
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

  const traicion = useTraicion(estado.cronica, vista);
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

  // En un móvil no cabe el mundo: al llegar mi turno, el mapa vuelve a mis territorios y a los que
  // puedo conquistar.
  const paraEncuadrar = useRef<readonly TerritorioId[]>([]);
  useEffect(() => {
    paraEncuadrar.current = [...opciones.keys(), ...alcanzables];
  });
  const eraMio = useRef(mio);
  useEffect(() => {
    const era = eraMio.current;
    eraMio.current = mio;
    if (!estrecha || !mio || era || !mapa.current) return;
    if (Date.now() - mapa.current.ultimoGesto() < RESPETO_GESTO_MS) return;
    const ids = paraEncuadrar.current;
    if (ids.length) mapa.current.centrar(ids.map((id) => TERRITORIOS[id].etiqueta));
  }, [mio, estrecha]);

  // Lo que hay que mirar para seguir debe estar a la vista. Solo se comprueba al cambiar lo
  // elegido, para no llevarse el mapa de las manos de quien lo está moviendo.
  const aLaVista = useRef<readonly TerritorioId[]>([]);
  useEffect(() => {
    aLaVista.current = [
      ...(orden ? enfoque.activos : []),
      ...[enfoque.origen, enfoque.destino, enfoque.mirado, resultado?.territorio].filter(
        (id) => id != null,
      ),
    ];
  });
  const ordenando = orden !== null && orden.tipo !== 'ajeno';
  // Se mueve en el acto, junto con el cambio que lo pide: más tarde se movería bajo el dedo.
  useEffect(() => {
    const puntos = aLaVista.current.map((id) => TERRITORIOS[id].etiqueta);
    if (!puntos.length || !mapa.current) return;
    const tranquilo = Date.now() - mapa.current.ultimoGesto() > RESPETO_GESTO_MS;
    if (estrecha && ordenando && tranquilo) mapa.current.acercarse(puntos);
    else if (elegido || tranquilo) mapa.current.asegurar(puntos);
    // Que se vaya el resultado de un ataque, o que cambie la barra, no mueve el mapa.
  }, [momento, elegido, ordenando, estrecha]);

  // ---------- Teclado ----------

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
      if (panel) setPanel(null);
      else if (!retroceder() && conAviso) darPorVisto();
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
  const tarjeta = orden && (
    <Tarjeta
      vista={vista}
      turno={turno}
      orden={orden}
      detallesAbiertos={panel === 'detalles'}
      alVerDetalles={() => alternar('detalles')}
      alVerPactos={() => setPanel('pactos')}
    />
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
        vista={vista}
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
        tarjeta={!estrecha && enTarjeta ? { id: enTarjeta, contenido: tarjeta } : null}
        sobre={sobre}
        conPropuesta={!estrecha && recibidas > 0 && panel !== 'pactos'}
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
          <AvisoTraicion traicion={traicion} vista={vista} />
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
        <TraicionRecogida traicion={traicion} />
      </div>

      {mio ? (
        <BarraTurno
          ref={pie}
          textoRef={texto}
          vista={vista}
          turno={turno}
          pactos={botonPactos}
          tarjeta={estrecha ? tarjeta : null}
        />
      ) : (
        <BarraInferior
          ref={pie}
          textoRef={texto}
          titulo={
            elegido
              ? MAPA[elegido].nombre
              : ((ultimaAjena && textoEvento(ultimaAjena.evento, vista)) ??
                (relevado ? 'Un bot juega tu turno' : `${activo?.apodo ?? 'Otra persona'} está pensando`))
          }
          detalle={
            elegido ? (
              <Ficha vista={vista} id={elegido} />
            ) : (
              (relevado
                ? 'Pulsa «Volver a jugar» para seguir tú.'
                : 'Mientras tanto puedes mirar el mapa y negociar.')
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
          contexto={elegido && masDetalles}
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
                repetirAviso();
                cerrarPanel();
              }}
            />
          )}
          {panel === 'detalles' && elegido && (
            <Detalles vista={vista} id={elegido} previa={previa} />
          )}
        </PanelLateral>
      )}
    </main>
  );
}

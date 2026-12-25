import type { OperacionDiplomatica, Pacto, TerritorioId, VistaPartida } from '@fronteras/shared';
import { MAPA } from '@fronteras/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAlto, usePantallaEstrecha } from '../ganchos';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import type { ControlMapa } from '../mapa/camara';
import { SIN_ENFOQUE } from '../mapa/Capas';
import { aLaVistaDe, sinCruzar } from '../mapa/cruces';
import { TERRITORIOS, type Punto } from '../mapa/datos';
import { Mapamundi, type Notas } from '../mapa/Mapamundi';
import { useConsultas } from '../motor/consultas';
import { Alianzas, ConfirmarTraicion } from '../partida/Alianzas';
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
import { Creditos } from '../partida/Creditos';
import { Cronica } from '../partida/Cronica';
import { DeDondeSalen } from '../partida/DeDondeSalen';
import { Ficha } from '../partida/Ficha';
import { consecuencia, enfoqueDe, significado } from '../partida/guia';
import { Marcador } from '../partida/Marcador';
import { PanelLateral } from '../partida/PanelLateral';
import { PanelSonido } from '../partida/PanelSonido';
import { Presentacion, usePresentacion } from '../partida/Presentacion';
import {
  darPorVisto,
  repetirAviso,
  textoAviso,
  useAvisoVisto,
  type AvisoInicial,
} from '../partida/primeraVez';
import { Ganas } from '../partida/Recuadro';
import { useRecogiendo } from '../partida/recogiendo';
import { IconoAlianza, IconoCronica, IconoSonido } from '../partida/Iconos';
import { useRueda } from '../partida/Rueda';
import {
  jugadaDe,
  ordenesAjenas,
  procedenciaDe,
  resultadoDe,
  resumenDe,
} from '../partida/seguimiento';
import { useTurno } from '../partida/useTurno';
import type { ClientePartida, EstadoCliente } from '../red/tipos';
import { sonido } from '../sonido/motor';
import { seOye, usePreferencias } from '../sonido/preferencias';
import { SIN_ATAQUES, sinAtaques, textoEvento } from '../textos';

type Panel = 'ganas' | 'alianzas' | 'marcador' | 'cronica' | 'ayuda' | 'sonido' | 'creditos';

/** Tras un gesto, durante este tiempo el mapa no se mueve solo para seguir a los demás. */
const RESPETO_GESTO_MS = 6_000;
/** Cuánto se enseña el resultado de una conquista si no se toca nada. */
const RESULTADO_MS = 7_000;
/** El toque que cierra el resultado no puede ser el final de un doble clic en «Conquistar». */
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

  const yo = jugadorDe(vista, vista.yo);
  const activo = jugadorDe(vista, vista.turno.jugadorId);
  const turno = useTurno(cliente, estado, vista);
  const { mio, orden, elegido, opciones, alcanzables, poniendo, elegir, retroceder } = turno;
  // La barra del turno propio es otro elemento.
  const abajo = useAlto(pie, 148, mio);
  const [panel, setPanel] = useState<Panel | null>(null);
  // Cambia con cada cosa que se elige.
  const momento = `${poniendo}-${orden?.tipo}-${elegido}-${orden?.tipo === 'atacar' ? orden.plan.origen : ''}`;
  const alternar = (p: Panel) => setPanel(panel === p ? null : p);

  /** Es mi turno, pero lo juega un bot. */
  const relevado = !mio && vista.turno.jugadorId === vista.yo;
  const sinConexion = estado.conexion !== 'conectado';
  const negociar = {
    ocupado: sinConexion || estado.pendiente.diplomacia !== null,
    alOperar: (operacion: OperacionDiplomatica) => void cliente.diplomacia(operacion),
  };
  const propuestas = vista.propuestas.filter((p) => p.para === vista.yo);
  const recibidas = propuestas.length;
  const [traicionando, setTraicionando] = useState<Pacto | null>(null);
  const rueda = useRueda({
    vista,
    cronica: estado.cronica,
    turno,
    consultas,
    relevado,
    diplomaciaOcupada: negociar.ocupado,
    alOperar: negociar.alOperar,
    alTraicionar: setTraicionando,
  });

  const conRueda = rueda?.id;
  useEffect(() => {
    if (conRueda) sonido.efecto('tocar');
  }, [conRueda]);
  const oir = usePreferencias();
  const sinSonido = !seOye(oir.musica) && !seOye(oir.efectos);

  // ---------- Lo que se destaca en el mapa ----------

  const presentando = usePresentacion(estado.cronica, vista);
  const recogiendo = useRecogiendo(vista.turno.numero, mio && !presentando);
  const enfoque = useMemo(
    () =>
      presentando
        ? { ...SIN_ENFOQUE, atenuar: true, soloLoMio: true }
        : enfoqueDe({ mio, orden, elegido, opciones, alcanzables, poniendo }),
    [presentando, mio, orden, elegido, opciones, alcanzables, poniendo],
  );
  // El aviso de la primera vez se va al hacer lo que dice, o al terminar el turno sin hacerlo.
  const cualAviso: AvisoInicial = sinAtaques(vista) ? 'preparar' : 'atacar';
  const avisoVisto = useAvisoVisto(cualAviso);
  const avisado = mio && !avisoVisto;
  const antes = useRef({ avisado, mio, cualAviso });
  useEffect(() => {
    const previo = antes.current;
    antes.current = { avisado, mio, cualAviso };
    if (previo.avisado && avisado && elegido) darPorVisto(cualAviso);
    // Al acabar el turno ya puede ser otra ronda: el visto es el que había.
    else if (previo.avisado && !mio) darPorVisto(previo.cualAviso);
  }, [mio, avisado, elegido, cualAviso]);
  const tocaAviso = avisado && !elegido && !poniendo && panel === null;
  const conAviso = tocaAviso && !presentando && !recogiendo;
  const cuantos = vista.jugadores.length;
  const notas = useMemo<Notas>(
    () => ({
      aviso: conAviso
        ? { ...textoAviso(cualAviso, cuantos), alCerrar: () => darPorVisto(cualAviso) }
        : undefined,
      // Desde que empieza el turno, para no mover el mapa cuando salga.
      sitioParaAviso: tocaAviso,
      activo: significado({ orden, poniendo }),
    }),
    [orden, poniendo, conAviso, tocaAviso, cualAviso, cuantos],
  );
  // ---------- Resultado de mi última conquista ----------

  const [visto, setVisto] = useState(() => estado.cronica.at(-1)?.id ?? 0);
  const ultimaConquista = estado.cronica.findLast(
    ({ evento }) => evento.tipo === 'conquista' && evento.jugadorId === vista.yo,
  );
  // De lo que hace el bot que juega por mí ya informa la barra.
  if (relevado && ultimaConquista && ultimaConquista.id > visto) setVisto(ultimaConquista.id);
  const conquistaNueva = mio && ultimaConquista && ultimaConquista.id > visto ? ultimaConquista : null;
  const resultado = useMemo(
    () =>
      conquistaNueva?.evento.tipo === 'conquista'
        ? resultadoDe(estado.cronica, conquistaNueva.evento)
        : null,
    [conquistaNueva, estado.cronica],
  );
  const conquistaId = conquistaNueva?.id;
  useEffect(() => {
    if (conquistaId === undefined) return;
    const desde = Date.now();
    const cerrar = () => setVisto(conquistaId);
    const alTocar = () => Date.now() - desde > RESULTADO_MINIMO_MS && cerrar();
    const espera = setTimeout(cerrar, RESULTADO_MS);
    window.addEventListener('pointerdown', alTocar);
    window.addEventListener('keydown', alTocar);
    return () => {
      clearTimeout(espera);
      window.removeEventListener('pointerdown', alTocar);
      window.removeEventListener('keydown', alTocar);
    };
  }, [conquistaId]);

  // ---------- Lo que hacen los demás ----------

  const traicion = useTraicion(estado.cronica, vista);
  const { numero } = vista.turno;
  // Al empezar mi turno se cuenta lo que me ha pasado, hasta que toco algo.
  const resumenPosible = useMemo(
    () =>
      !mio
        ? null
        : sinAtaques(vista)
          ? `${SIN_ATAQUES} Prepara tus fronteras.`
          : resumenDe(estado.cronica, vista),
    [mio, estado.cronica, vista],
  );
  const [comienzo, setComienzo] = useState<{ numero: number; momento: string | null }>({
    numero,
    momento,
  });
  if (comienzo.numero !== numero) setComienzo({ numero, momento });
  else if (comienzo.momento !== null && comienzo.momento !== momento)
    setComienzo({ numero, momento: null });
  const resumen = comienzo.momento === momento && !(conAviso && sinAtaques(vista)) ? resumenPosible : null;

  const procedencia = useMemo(
    () => procedenciaDe(estado.cronica, vista),
    [estado.cronica, vista],
  );

  const ajenas = ordenesAjenas(estado.cronica, vista, mio);
  const ultimaAjena = ajenas.at(-1);
  const jugada = useMemo(() => (ultimaAjena ? jugadaDe(ultimaAjena.evento) : null), [ultimaAjena]);
  const mirando = useRef(false);
  useEffect(() => {
    mirando.current = elegido !== null;
  });
  useEffect(() => {
    // Con una rueda abierta, el mapa se queda donde está.
    if (!jugada || !mapa.current || mirando.current) return;
    if (Date.now() - mapa.current.ultimoGesto() < RESPETO_GESTO_MS) return;
    mapa.current.asegurar(aLaVistaDe(jugada.origen, jugada.destino, []));
  }, [jugada]);

  // En un móvil no cabe el mundo: al llegar mi turno, el mapa vuelve a mis territorios y a los que
  // puedo conquistar.
  const paraEncuadrar = useRef<readonly TerritorioId[]>([]);
  useEffect(() => {
    const propios = [...opciones.keys()];
    paraEncuadrar.current = [...propios, ...sinCruzar(alcanzables, propios)];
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
  const aLaVista = useRef<readonly Punto[]>([]);
  useEffect(() => {
    const { origen, destino, mirado, activos } = enfoque;
    aLaVista.current = [
      ...aLaVistaDe(origen ?? mirado, destino, orden ? [...activos] : []),
      ...(resultado ? [TERRITORIOS[resultado.territorio].etiqueta] : []),
    ];
  });
  const ordenando = orden !== null && orden.tipo !== 'ajeno';
  // Se mueve en el acto, junto con el cambio que lo pide: más tarde se movería bajo el dedo.
  useEffect(() => {
    const puntos = aLaVista.current;
    if (!puntos.length || !mapa.current) return;
    const tranquilo = Date.now() - mapa.current.ultimoGesto() > RESPETO_GESTO_MS;
    if (estrecha && ordenando && tranquilo) mapa.current.acercarse(puntos);
    else if (elegido || tranquilo) mapa.current.asegurar(puntos);
    // Que se vaya el resultado de una conquista, o que cambie la barra, no mueve el mapa.
  }, [momento, elegido, ordenando, estrecha]);

  // ---------- Teclado ----------

  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]'))
        return;
      if (panel) setPanel(null);
      else if (!retroceder() && conAviso) darPorVisto(cualAviso);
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
  const cerrarTraicion = useCallback(() => setTraicionando(null), []);
  const titulosPanel: Record<Panel, string> = {
    ganas: 'Lo que ganas por turno',
    alianzas: 'Alianzas',
    marcador: 'Marcador',
    cronica: 'Crónica',
    ayuda: 'Cómo se juega',
    sonido: 'Sonido',
    creditos: 'Créditos',
  };

  /** En un móvil, con una propuesta pendiente, su botón va arriba a la derecha. */
  const botonPropuesta = estrecha && recibidas > 0;
  const sobre = (botonPropuesta ? 56 : 0) + (resumen ? 76 : 0);

  const ganas = { abierto: panel === 'ganas', alAbrir: () => alternar('ganas') };

  const botonAlianzas = (
    <button
      type="button"
      className="boton px-2 text-[17px] estrecha:gap-1 estrecha:px-1 estrecha:text-[15px]"
      aria-expanded={panel === 'alianzas'}
      onClick={() => alternar('alianzas')}
    >
      Alianzas
      {recibidas > 0 && (
        <span className="rounded-full bg-white px-2 text-base text-noche estrecha:px-1.5 estrecha:text-sm">
          {recibidas}
          <span className="sr-only"> por responder</span>
        </span>
      )}
    </button>
  );

  return (
    <main className="relative h-dvh overflow-clip">
      <BarraSuperior
        ref={cabecera}
        vista={vista}
        sala={estado.sala}
        finTurnoMs={estado.finTurnoMs}
        desfaseMs={estado.desfaseMs}
        alAbrirMarcador={() => alternar('marcador')}
        ganas={mio ? ganas : null}
      />
      <Mapamundi
        vista={vista}
        seleccion={elegido}
        enfoque={enfoque}
        notas={notas}
        resultado={resultado}
        jugada={presentando ? null : jugada}
        recogiendo={recogiendo}
        rueda={rueda}
        alTocarFuera={() => rueda && turno.soltar()}
        sobre={sobre}
        conPropuesta={!estrecha && recibidas > 0}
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
          {/* En un móvil en horizontal, a un lado: a lo ancho taparía media zona propia. */}
          <div role="status" className="baja:max-w-52">
            {presentando && <Presentacion vista={vista} />}
            {resumen && !presentando && (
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
      </div>

      {/* En un móvil, la propuesta entera taparía lo que hay que tocar. */}
      {botonPropuesta && (
        <button
          type="button"
          className="boton boton-claro absolute right-3 z-10 max-w-44 px-3"
          style={{ top: arriba + 12 }}
          onClick={() => setPanel('alianzas')}
        >
          <span className="truncate">
            {recibidas === 1 ? 'Propuesta de alianza' : `${recibidas} propuestas`}
          </span>
        </button>
      )}

      <div
        className="pointer-events-none absolute inset-x-0 z-10 flex items-end gap-3 pr-20 pl-6 estrecha:gap-1 estrecha:pl-3"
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
            <span aria-live="polite" className="max-w-78 py-1.5 leading-5 text-niebla estrecha:sr-only">
              {ultimoTexto}
            </span>
          </button>
        )}
        <button
          type="button"
          aria-label="Cómo se juega"
          aria-expanded={panel === 'ayuda'}
          onClick={() => alternar('ayuda')}
          className="boton pointer-events-auto mb-3 shrink-0 bg-noche px-4 estrecha:h-11 estrecha:min-h-11 estrecha:w-11 estrecha:px-0"
        >
          <span className="estrecha:hidden">Cómo se juega</span>
          <span className="hidden text-2xl estrecha:inline">?</span>
        </button>
        {!estrecha && (
          <div aria-live="polite">
            {propuestas[0] && (
              <button
                type="button"
                className="boton boton-claro surgir pointer-events-auto mb-3 px-4"
                aria-expanded={panel === 'alianzas'}
                onClick={() => alternar('alianzas')}
              >
                <IconoAlianza />
                {recibidas === 1
                  ? `${jugadorDe(vista, propuestas[0].de)?.apodo} te propone una alianza`
                  : `${recibidas} propuestas de alianza`}
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          aria-label={sinSonido ? 'Sonido, apagado' : 'Sonido'}
          title="Sonido"
          aria-expanded={panel === 'sonido'}
          onClick={() => alternar('sonido')}
          className="boton pointer-events-auto mb-3 h-11 min-h-11 w-11 shrink-0 bg-noche px-0"
        >
          <IconoSonido apagado={sinSonido} />
        </button>
        <TraicionRecogida traicion={traicion} />
      </div>

      {mio ? (
        <BarraTurno
          ref={pie}
          textoRef={texto}
          vista={vista}
          turno={turno}
          alianzas={botonAlianzas}
          procedencia={procedencia}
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
              <Ficha vista={vista} id={elegido}>
                {orden && consecuencia(vista, orden, 0, false)}
              </Ficha>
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
          recuadro={yo && !yo.eliminado && <Ganas jugador={yo} grande {...ganas} />}
          alianzas={botonAlianzas}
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
          {panel === 'ganas' && <DeDondeSalen vista={vista} />}
          {panel === 'alianzas' && (
            <Alianzas
              vista={vista}
              cronica={estado.cronica}
              {...negociar}
              alDecir={(tipo, para) => cliente.mensajeRapido(tipo, para)}
              sinConexion={sinConexion}
            />
          )}
          {panel === 'marcador' && <Marcador vista={vista} />}
          {panel === 'cronica' && <Cronica entradas={estado.cronica} vista={vista} />}
          {panel === 'ayuda' && (
            <ComoSeJuega
              jugadores={cuantos}
              alRepetir={() => {
                repetirAviso();
                cerrarPanel();
              }}
              alVerCreditos={() => setPanel('creditos')}
            />
          )}
          {panel === 'sonido' && <PanelSonido alVerCreditos={() => setPanel('creditos')} />}
          {panel === 'creditos' && <Creditos />}
        </PanelLateral>
      )}
      {traicionando && (
        <ConfirmarTraicion
          vista={vista}
          pacto={traicionando}
          ocupado={negociar.ocupado}
          alCerrar={cerrarTraicion}
          alConfirmar={() => {
            negociar.alOperar({ tipo: 'traicionar', pactoId: traicionando.id });
            setTraicionando(null);
          }}
        />
      )}
    </main>
  );
}

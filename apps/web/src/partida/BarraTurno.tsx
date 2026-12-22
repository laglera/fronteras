import {
  BALANCE,
  MAPA,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { ReactNode, Ref } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { tropas } from '../textos';
import { BarraInferior } from './BarraInferior';
import { BotonSeguro } from './BotonSeguro';
import { Cantidad } from './Cantidad';
import { fraseDe, HAMBRE, motivoDe, socioDe } from './guia';
import { IndicadorPasos } from './IndicadorPasos';
import { motivoVacio } from './pasos';
import { problemaDe } from './problemas';
import type { Turno } from './useTurno';

interface PropsFicha {
  vista: VistaPartida;
  id: TerritorioId;
  /** Por qué no sirve para lo que se está haciendo. */
  motivo?: string | null;
  /** Mientras se recluta: el titular habla de otra cosa y aquí van su nombre y lo marcado. */
  nuevas?: { marcadas: number; tope: number };
  /** Algo más importante que sus problemas. */
  aviso?: string | null;
}

const conPunto = (texto: string | null) => texto && `${texto}.`;

/** Lo que conviene saber de un territorio a primera vista. */
export function Ficha({ vista, id, motivo, nuevas, aviso }: PropsFicha) {
  const t = vista.territorios[id];
  const dueno = jugadorDe(vista, t.dueno);
  const problema = aviso ?? (motivo ? null : conPunto(problemaDe(vista, id)));
  return (
    <>
      <p className="flex min-w-0 items-center gap-x-1.5">
        {nuevas ? (
          <b className="truncate text-white">{MAPA[id].nombre}</b>
        ) : (
          <>
            {dueno && <Simbolo asiento={dueno.asiento} tamano={17} />}
            <span className="max-w-40 truncate">
              {!dueno ? 'Neutral' : dueno.id === vista.yo ? 'Tuyo' : dueno.apodo}
            </span>
            {dueno?.esBot && <EtiquetaBot />}
          </>
        )}
        <span className="whitespace-nowrap">
          · {tropas(t.tropas)} ·{' '}
          {nuevas?.marcadas ? (
            <b className="text-white">
              +{nuevas.marcadas} de {nuevas.tope} posibles
            </b>
          ) : (
            `${t.poblacion} de población`
          )}
        </span>
      </p>
      {/* Una sola línea: el resto está en «Más detalles». */}
      {problema ? <b className="block text-ocaso">{problema}</b> : motivo && <p>{motivo}</p>}
    </>
  );
}

/** Hasta aquí, un titular cabe en una sola línea de un móvil. */
const TITULO_CORTO = 36;

interface Props {
  ref: Ref<HTMLElement>;
  textoRef: Ref<HTMLDivElement>;
  vista: VistaPartida;
  turno: Turno;
  /** El ataque que se está preparando. */
  previa: VistaPreviaCombate | null;
  pactos: ReactNode;
  masDetalles: ReactNode;
  alVerPactos: () => void;
}

/** La barra durante el turno propio: el paso, qué se espera y con qué botón se sigue. */
export function BarraTurno({ vista, turno, previa, ...p }: Props) {
  const { paso, foco, ocupado, marcadas } = turno;
  const { origen, destino, mirado } = foco;
  const confirmando = origen !== null && destino !== null;
  const eligiendo = origen !== null || destino !== null;
  const { titulo, detalle, cifras, grave } = fraseDe(vista, turno, previa);
  // Al reclutar manda la cuenta de tropas; la ficha del territorio tocado va con sus botones.
  const reclutando = paso === 'reclutar' && mirado && turno.opciones.has(mirado) ? mirado : null;
  const ajeno = mirado && !reclutando ? mirado : null;
  const marcadasAqui = (reclutando && turno.borrador.get(reclutando)) || 0;
  const motivoReclutando = reclutando && motivoDe(vista, turno, reclutando);
  const pasaraHambre = jugadorDe(turno.prevista, vista.yo)?.prevision.hambre;
  const agotado = motivoVacio(vista, turno.opciones, paso) !== null;

  const principal = confirmando
    ? { asunto: paso, texto: paso === 'atacar' ? 'Atacar' : 'Mover', alPulsar: turno.confirmar }
    : paso === 'reclutar'
      ? {
          asunto: 'a-atacar',
          texto: marcadas ? `Reclutar ${marcadas} e ir a atacar` : 'Ir a atacar',
          alPulsar: turno.irAAtacar,
        }
      : paso === 'atacar'
        ? { asunto: 'a-mover', texto: 'Ir a mover', alPulsar: turno.irAMover }
        : { asunto: 'terminar', texto: 'Terminar turno', alPulsar: turno.terminar };
  const color =
    confirmando && paso === 'atacar'
      ? 'boton-fuego'
      : confirmando || marcadas || agotado
        ? 'boton-brasa'
        : 'boton-claro';

  return (
    <BarraInferior
      ref={p.ref}
      textoRef={p.textoRef}
      pasos={<IndicadorPasos paso={paso} bloqueado={ocupado} alVolver={turno.volver} />}
      titulo={titulo}
      detalle={
        ajeno ? (
          <Ficha vista={vista} id={ajeno} motivo={motivoDe(vista, turno, ajeno)} />
        ) : reclutando && !turno.nota ? (
          <Ficha
            vista={turno.prevista}
            id={reclutando}
            motivo={motivoReclutando}
            nuevas={{ marcadas: marcadasAqui, tope: turno.topes.get(reclutando) ?? 0 }}
            // Si el toque no ha servido de nada, lo primero es decir por qué.
            aviso={pasaraHambre && (marcadasAqui || !motivoReclutando) ? HAMBRE : null}
          />
        ) : (
          detalle && (
            <span className={grave ? 'text-ocaso' : ''}>
              {detalle}
              {cifras && (
                // En un móvil, si el titular ya ocupa dos líneas, no caben.
                <span className={titulo.length > TITULO_CORTO ? 'estrecha:hidden' : 'baja:hidden'}>
                  {' '}
                  {cifras}
                </span>
              )}
            </span>
          )
        )
      }
      contexto={
        confirmando ? (
          <>
            <Cantidad
              etiqueta={paso === 'atacar' ? 'Tropas que envías' : 'Tropas que se mueven'}
              valor={turno.cantidad}
              maximo={turno.maximo}
              alCambiar={turno.alCantidad}
            />
            {p.masDetalles}
          </>
        ) : ajeno ? (
          <>
            {paso === 'atacar' && socioDe(vista, ajeno) && (
              <button type="button" className="boton px-4 text-ocaso" onClick={p.alVerPactos}>
                Romper el pacto…
              </button>
            )}
            {p.masDetalles}
          </>
        ) : paso === 'reclutar' && (reclutando || marcadas > 0) ? (
          <>
            <ControlesRecluta vista={vista} turno={turno} id={reclutando} />
            {reclutando && p.masDetalles}
          </>
        ) : (
          eligiendo && p.masDetalles
        )
      }
      pactos={p.pactos}
      secundario={
        (eligiendo || paso !== 'mover') && (
          <BotonSeguro
            asunto={eligiendo ? 'cancelar' : 'terminar'}
            ocupado={ocupado}
            className="px-1.5 text-[17px] estrecha:text-base estrecha:leading-[18px]"
            alPulsar={eligiendo ? turno.retroceder : turno.terminar}
          >
            {eligiendo ? 'Cancelar' : marcadas ? 'Reclutar y terminar' : 'Terminar turno'}
          </BotonSeguro>
        )
      }
      principal={
        <BotonSeguro
          asunto={principal.asunto}
          ocupado={ocupado || (confirmando && paso === 'atacar' && !previa)}
          className={`${color} px-3 text-[21px] estrecha:text-[18px]`}
          alPulsar={principal.alPulsar}
        >
          {principal.texto}
        </BotonSeguro>
      }
    />
  );
}

/** Quitar lo marcado y fortificar, que también se paga aquí. */
function ControlesRecluta(p: { vista: VistaPartida; turno: Turno; id: TerritorioId | null }) {
  const { turno, id } = p;
  const { oroPorNivel, nivelMaximo } = BALANCE.fortificar;
  const nivel = id ? p.vista.territorios[id].fortificacion : nivelMaximo;
  const { quita, falta } = id ? turno.fortificacion(id) : { quita: 0, falta: 0 };
  return (
    <>
      {id && turno.borrador.has(id) && (
        <button
          type="button"
          className="boton h-11 w-12 shrink-0 px-0 py-0 text-2xl estrecha:w-11"
          aria-label={`Quitar una tropa de ${MAPA[id].nombre}`}
          aria-disabled={turno.ocupado || undefined}
          onClick={() => !turno.ocupado && turno.quitar(id)}
        >
          −
        </button>
      )}
      {turno.marcadas > 0 && (
        <button
          type="button"
          className="boton boton-orden"
          aria-disabled={turno.ocupado || undefined}
          onClick={() => !turno.ocupado && turno.deshacer()}
        >
          Deshacer todo
        </button>
      )}
      {id && nivel < nivelMaximo && (
        <BotonSeguro
          asunto={`${id}-${nivel}`}
          ocupado={turno.ocupado || falta > 0}
          // Con las tropas que se quitan, el texto debe seguir cabiendo en dos líneas de un móvil.
          className={`boton-orden ${quita ? 'text-balance estrecha:flex-[1.8] estrecha:px-1 estrecha:text-sm estrecha:leading-[17px]' : 'estrecha:flex-[1.5]'}`}
          alPulsar={() => turno.fortificar(id)}
        >
          {falta > 0
            ? `Fortificar: ${falta === 1 ? 'falta' : 'faltan'} ${falta} de oro`
            : `Fortificar por ${oroPorNivel} de oro${quita ? ` (quita ${tropas(quita)})` : ''}`}
        </BotonSeguro>
      )}
    </>
  );
}

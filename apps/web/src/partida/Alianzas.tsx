import {
  BALANCE,
  type JugadorId,
  type JugadorVista,
  type OperacionDiplomatica,
  type Pacto,
  type TipoMensajeRapido,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import type { EntradaCronica } from '../red/tipos';
import { plural, textoMensajeRapido } from '../textos';
import { IconoAlianza } from './Iconos';
import { BotonesRespuesta } from './Propuestas';
import { haRechazado } from './seguimiento';

interface Props {
  vista: VistaPartida;
  cronica: readonly EntradaCronica[];
  alOperar: (operacion: OperacionDiplomatica) => void;
  alDecir: (tipo: TipoMensajeRapido, destino?: JugadorId) => void;
  ocupado: boolean;
  sinConexion: boolean;
}

export function Alianzas({ vista, cronica, alOperar, alDecir, ocupado, sinConexion }: Props) {
  const consultas = useConsultas();
  const [traicion, setTraicion] = useState<Pacto | null>(null);
  const rivales = vista.jugadores.filter((j) => j.id !== vista.yo && !j.eliminado);
  const ajenos = vista.pactos.filter((p) => !p.jugadores.includes(vista.yo));

  const motivos = rivales.map(({ id }) =>
    consultas.comprobarDiplomacia(vista, { tipo: 'proponer', para: id }),
  );
  // Lo que impide cualquier alianza se dice una vez, y no con cada jugador.
  const general =
    motivos[0] && motivos.every((m) => m?.mensaje === motivos[0]?.mensaje) ? motivos[0] : null;

  return (
    <div className="grid gap-5">
      {general ? (
        <p className="rounded-[6px] bg-noche-2 px-4 py-3">{general.mensaje}</p>
      ) : (
        <p className="text-niebla">
          Una alianza dura esta ronda y {BALANCE.pactos.rondasExtra} más. Mientras tanto no podéis
          atacaros. Solo puedes tener una, y al final gana una sola persona.
        </p>
      )}

      <ul>
        {rivales.map((rival) => (
          <Rival
            key={rival.id}
            vista={vista}
            rival={rival}
            rechazada={haRechazado(cronica, vista.yo, rival.id)}
            sinPropuestas={general !== null}
            ocupado={ocupado}
            alOperar={alOperar}
            alTraicionar={setTraicion}
          />
        ))}
      </ul>

      {ajenos.length > 0 && (
        <section>
          <h3 className="font-bold">Alianzas entre los demás</h3>
          <ul className="mt-1.5 grid gap-1.5">
            {ajenos.map((p) => (
              <li key={p.id} className="flex gap-2 text-niebla">
                <span className="mt-0.5">
                  <IconoAlianza />
                </span>
                <span>
                  {p.jugadores.map((j) => jugadorDe(vista, j)?.apodo).join(' y ')}, hasta que acabe la
                  ronda {p.hastaRonda}
                  {p.canceladoPor && ', ya cancelada'}.
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Mensajes rivales={rivales} alDecir={alDecir} bloqueado={sinConexion} />

      {traicion && (
        <ConfirmarTraicion
          vista={vista}
          pacto={traicion}
          ocupado={ocupado}
          alCerrar={() => setTraicion(null)}
          alConfirmar={() => {
            alOperar({ tipo: 'traicionar', pactoId: traicion.id });
            setTraicion(null);
          }}
        />
      )}
    </div>
  );
}

interface PropsRival {
  vista: VistaPartida;
  rival: JugadorVista;
  /** No ha querido la alianza que le acabo de proponer. */
  rechazada: boolean;
  sinPropuestas: boolean;
  ocupado: boolean;
  alOperar: (operacion: OperacionDiplomatica) => void;
  alTraicionar: (pacto: Pacto) => void;
}

function Rival(props: PropsRival) {
  const { vista, rival, rechazada, sinPropuestas, ocupado, alOperar, alTraicionar } = props;
  const consultas = useConsultas();
  const pacto = vista.pactos.find(
    (p) => p.jugadores.includes(vista.yo) && p.jugadores.includes(rival.id),
  );
  const recibida = vista.propuestas.find((p) => p.de === rival.id && p.para === vista.yo);
  const motivo = consultas.comprobarDiplomacia(vista, { tipo: 'proponer', para: rival.id });
  return (
    <li className="border-t border-noche-3 py-3.5">
      <h3 className="flex items-center gap-2 text-xl font-bold">
        <Simbolo asiento={rival.asiento} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{rival.apodo}</span>
        {rival.esBot && <EtiquetaBot />}
      </h3>
      <p role="status" className="text-[15px]">
        {rechazada && !pacto && 'Ha rechazado tu propuesta.'}
      </p>
      {recibida && (
        <div className="mt-2 rounded-[6px] bg-white p-3 text-noche">
          <p>
            Te propone una <b>alianza</b> hasta que acabe la ronda{' '}
            {vista.ronda + BALANCE.pactos.rondasExtra}.
          </p>
          <BotonesRespuesta
            vista={vista}
            propuesta={recibida}
            ocupado={ocupado}
            alOperar={alOperar}
          />
        </div>
      )}
      {pacto && (
        <Vigente
          vista={vista}
          pacto={pacto}
          ocupado={ocupado}
          alCancelar={() => alOperar({ tipo: 'cancelar', pactoId: pacto.id })}
          alTraicionar={() => alTraicionar(pacto)}
        />
      )}
      {!pacto &&
        !recibida &&
        !sinPropuestas &&
        (motivo ? (
          <p className="mt-2 text-[15px] text-niebla">{motivo.mensaje}</p>
        ) : (
          <button
            type="button"
            className="boton mt-2 px-4"
            disabled={ocupado}
            onClick={() => alOperar({ tipo: 'proponer', para: rival.id })}
          >
            <IconoAlianza />
            Proponer alianza
          </button>
        ))}
    </li>
  );
}

function Vigente(props: {
  vista: VistaPartida;
  pacto: Pacto;
  ocupado: boolean;
  alCancelar: () => void;
  alTraicionar: () => void;
}) {
  const { vista, pacto, ocupado, alCancelar, alTraicionar } = props;
  const consultas = useConsultas();
  const sinCancelar = consultas.comprobarDiplomacia(vista, {
    tipo: 'cancelar',
    pactoId: pacto.id,
  });
  return (
    <div className="mt-2 rounded-[6px] bg-noche-2 p-3">
      <p className="flex items-center gap-2">
        <IconoAlianza />
        <b>Alianza</b>
        <span className="text-niebla">hasta que acabe la ronda {pacto.hastaRonda}</span>
      </p>
      <p className="mt-1 text-[15px] text-niebla">
        {sinCancelar
          ? pacto.canceladoPor === vista.yo
            ? 'La has cancelado tú.'
            : sinCancelar.mensaje
          : `Cancelar no tiene castigo: la alianza sigue ${plural(BALANCE.pactos.rondasAviso, 'ronda más', 'rondas más')}.`}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {!sinCancelar && (
          <button
            type="button"
            className="boton bg-noche-3 px-4"
            disabled={ocupado}
            onClick={alCancelar}
          >
            Cancelar con aviso
          </button>
        )}
        <button
          type="button"
          className="boton bg-noche-3 px-4 text-ocaso"
          disabled={ocupado}
          onClick={alTraicionar}
        >
          Traicionar…
        </button>
      </div>
    </div>
  );
}

/** Pregunta antes de romper una alianza sin avisar. */
export function ConfirmarTraicion(props: {
  vista: VistaPartida;
  pacto: Pacto;
  ocupado: boolean;
  alCerrar: () => void;
  alConfirmar: () => void;
}) {
  const { vista, pacto, ocupado, alCerrar, alConfirmar } = props;
  const dialogo = useRef<HTMLDialogElement>(null);
  const socio = pacto.jugadores.find((j) => j !== vista.yo) ?? vista.yo;
  const nombre = jugadorDe(vista, socio)?.apodo;
  // La alianza puede terminar solo mientras se piensa.
  const vigente = vista.pactos.some((p) => p.id === pacto.id);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    return () => d.close?.();
  }, []);
  useEffect(() => {
    if (!vigente) alCerrar();
  }, [vigente, alCerrar]);

  return (
    <dialog
      ref={dialogo}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      aria-labelledby="titulo-traicion"
      className="m-auto w-[min(29rem,calc(100vw-2rem))] rounded-[10px] bg-noche p-6 text-white"
    >
      <h2 id="titulo-traicion" className="text-[27px] leading-8 font-bold">
        ¿Traicionar a {nombre}?
      </h2>
      <p className="mt-3 text-lg text-niebla">
        La alianza se rompe ahora mismo y podréis atacaros. A cambio, no podrás aliarte con nadie
        hasta que acabe la ronda {vista.ronda + BALANCE.pactos.rondasSinPactosPorTraicion}, y todos
        los jugadores se enteran.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="boton min-h-12 flex-1" onClick={alCerrar}>
          Mantener la alianza
        </button>
        <button
          type="button"
          className="boton boton-fuego min-h-12 flex-1"
          disabled={ocupado}
          onClick={alConfirmar}
        >
          Traicionar
        </button>
      </div>
    </dialog>
  );
}

const PAUSA_MS = 1_500;

function Mensajes(props: {
  rivales: readonly JugadorVista[];
  alDecir: Props['alDecir'];
  bloqueado: boolean;
}) {
  const [enPausa, setEnPausa] = useState(false);
  useEffect(() => {
    if (!enPausa) return;
    const t = setTimeout(() => setEnPausa(false), PAUSA_MS);
    return () => clearTimeout(t);
  }, [enPausa]);

  const decir = (tipo: TipoMensajeRapido, destino?: JugadorId) => {
    if (enPausa) return;
    props.alDecir(tipo, destino);
    setEnPausa(true);
  };
  const boton = (texto: string, tipo: TipoMensajeRapido, destino?: JugadorId) => (
    <button
      key={texto}
      type="button"
      className="boton px-4 aria-disabled:text-humo"
      disabled={props.bloqueado}
      aria-disabled={enPausa}
      onClick={() => decir(tipo, destino)}
    >
      {texto}
    </button>
  );
  return (
    <section>
      <h3 className="font-bold">Mensajes para todos</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {(['alianza', 'gracias', 'arrepentiras'] as const).map((tipo) =>
          boton(textoMensajeRapido(tipo, null), tipo),
        )}
        {props.rivales.map((rival) =>
          boton(textoMensajeRapido('cuidado', rival.apodo), 'cuidado', rival.id),
        )}
      </div>
    </section>
  );
}

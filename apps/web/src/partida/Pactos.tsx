import {
  BALANCE,
  type ErrorMotor,
  type JugadorId,
  type JugadorVista,
  type OperacionDiplomatica,
  type Pacto,
  type TipoMensajeRapido,
  type TipoPacto,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import { NOMBRE_PACTO, plural, textoMensajeRapido } from '../textos';
import { IconoPacto } from './Iconos';
import { BotonesRespuesta } from './Propuestas';

const TIPOS: readonly TipoPacto[] = ['noAgresion', 'alianza'];

export const VENTAJAS: Record<TipoPacto, string> = {
  noAgresion: 'No podéis atacaros.',
  alianza: `No podéis atacaros, compartís suministro y las tropas vecinas del otro ayudan a defender con un ${BALANCE.pactos.apoyoDefensivo * 100} %.`,
};

interface Props {
  vista: VistaPartida;
  alOperar: (operacion: OperacionDiplomatica) => void;
  alDecir: (tipo: TipoMensajeRapido, destino?: JugadorId) => void;
  ocupado: boolean;
  sinConexion: boolean;
}

export function Pactos({ vista, alOperar, alDecir, ocupado, sinConexion }: Props) {
  const consultas = useConsultas();
  const [traicion, setTraicion] = useState<Pacto | null>(null);
  const rivales = vista.jugadores.filter((j) => j.id !== vista.yo && !j.eliminado);
  const ajenos = vista.pactos.filter((p) => !p.jugadores.includes(vista.yo));

  const motivos = rivales.flatMap(({ id }) =>
    TIPOS.map((pacto) =>
      consultas.comprobarDiplomacia(vista, {
        tipo: 'proponer',
        para: id,
        pacto,
      }),
    ),
  );
  // Lo que impide cualquier pacto se dice una vez, y no con cada jugador.
  const general =
    motivos[0] && motivos.every((m) => m?.mensaje === motivos[0]?.mensaje) ? motivos[0] : null;

  return (
    <div className="grid gap-5">
      {general ? (
        <p className="rounded-[6px] bg-noche-2 px-4 py-3">{general.mensaje}</p>
      ) : (
        <p className="text-niebla">
          Negocia cuando quieras, aunque no sea tu turno. Las propuestas son privadas; los pactos
          firmados los ve todo el mundo.
        </p>
      )}

      <ul>
        {rivales.map((rival) => (
          <Rival
            key={rival.id}
            vista={vista}
            rival={rival}
            sinPropuestas={general !== null}
            ocupado={ocupado}
            alOperar={alOperar}
            alTraicionar={setTraicion}
          />
        ))}
      </ul>

      {ajenos.length > 0 && (
        <section>
          <h3 className="font-bold">Pactos entre los demás</h3>
          <ul className="mt-1.5 grid gap-1.5">
            {ajenos.map((p) => (
              <li key={p.id} className="flex gap-2 text-niebla">
                <span className="mt-0.5">
                  <IconoPacto tipo={p.tipo} />
                </span>
                <span>
                  {p.jugadores.map((j) => jugadorDe(vista, j)?.apodo).join(' y ')}:{' '}
                  {NOMBRE_PACTO[p.tipo].toLowerCase()} hasta que acabe la ronda {p.hastaRonda}
                  {p.canceladoPor && ', ya cancelado'}.
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Mensajes rivales={rivales} alDecir={alDecir} bloqueado={sinConexion} />

      <details>
        <summary className="flex min-h-11 items-center font-bold underline underline-offset-4">
          Qué da cada pacto
        </summary>
        <div className="grid gap-2 text-niebla">
          {TIPOS.map((tipo) => (
            <p key={tipo}>
              <b className="text-white">{NOMBRE_PACTO[tipo]}.</b> {VENTAJAS[tipo]} Dura esta ronda y{' '}
              {BALANCE.pactos.rondasExtra[tipo]} más.
            </p>
          ))}
          <p>Solo puedes tener uno de cada tipo. Aunque te alíes, solo gana una persona.</p>
        </div>
      </details>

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
  sinPropuestas: boolean;
  ocupado: boolean;
  alOperar: (operacion: OperacionDiplomatica) => void;
  alTraicionar: (pacto: Pacto) => void;
}

function Rival({ vista, rival, sinPropuestas, ocupado, alOperar, alTraicionar }: PropsRival) {
  const consultas = useConsultas();
  const vigentes = vista.pactos.filter(
    (p) => p.jugadores.includes(vista.yo) && p.jugadores.includes(rival.id),
  );
  const recibidas = vista.propuestas.filter((p) => p.de === rival.id && p.para === vista.yo);
  const opciones: { tipo: TipoPacto; motivo: ErrorMotor | null }[] = TIPOS.filter(
    (tipo) => !vigentes.some((p) => p.tipo === tipo) && !recibidas.some((p) => p.tipo === tipo),
  ).map((tipo) => ({
    tipo,
    motivo: consultas.comprobarDiplomacia(vista, {
      tipo: 'proponer',
      para: rival.id,
      pacto: tipo,
    }),
  }));
  const explicaciones = [...new Set(opciones.flatMap(({ motivo }) => motivo?.mensaje ?? []))];
  return (
    <li className="border-t border-noche-3 py-3.5">
      <h3 className="flex items-center gap-2 text-xl font-bold">
        <Simbolo asiento={rival.asiento} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{rival.apodo}</span>
        {rival.esBot && <EtiquetaBot />}
      </h3>
      {recibidas.map((p) => (
        <div key={p.id} className="mt-2 rounded-[6px] bg-white p-3 text-noche">
          <p>
            Te propone <b>{NOMBRE_PACTO[p.tipo].toLowerCase()}</b> hasta que acabe la ronda{' '}
            {vista.ronda + BALANCE.pactos.rondasExtra[p.tipo]}. {VENTAJAS[p.tipo]}
          </p>
          <BotonesRespuesta vista={vista} propuesta={p} ocupado={ocupado} alOperar={alOperar} />
        </div>
      ))}
      {vigentes.map((pacto) => (
        <PactoVigente
          key={pacto.id}
          vista={vista}
          pacto={pacto}
          ocupado={ocupado}
          alCancelar={() => alOperar({ tipo: 'cancelar', pactoId: pacto.id })}
          alTraicionar={() => alTraicionar(pacto)}
        />
      ))}
      {!sinPropuestas && (
        <>
          <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
            {opciones.map(
              ({ tipo, motivo }) =>
                !motivo && (
                  <button
                    key={tipo}
                    type="button"
                    className="boton px-4"
                    disabled={ocupado}
                    onClick={() =>
                      alOperar({
                        tipo: 'proponer',
                        para: rival.id,
                        pacto: tipo,
                      })
                    }
                  >
                    <IconoPacto tipo={tipo} />
                    Proponer {NOMBRE_PACTO[tipo].toLowerCase()}
                  </button>
                ),
            )}
          </div>
          {explicaciones.map((texto) => (
            <p key={texto} className="mt-2 text-[15px] text-niebla">
              {texto}
            </p>
          ))}
        </>
      )}
    </li>
  );
}

function PactoVigente(props: {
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
        <IconoPacto tipo={pacto.tipo} />
        <b>{NOMBRE_PACTO[pacto.tipo]}</b>
        <span className="text-niebla">hasta que acabe la ronda {pacto.hastaRonda}</span>
      </p>
      <p className="mt-1 text-[15px] text-niebla">
        {sinCancelar
          ? pacto.canceladoPor === vista.yo
            ? 'Lo has cancelado tú.'
            : sinCancelar.mensaje
          : `Cancelar no tiene castigo: el pacto sigue ${plural(BALANCE.pactos.rondasAviso, 'ronda más', 'rondas más')}.`}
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

function ConfirmarTraicion(props: {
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
  const otroPacto = vista.pactos.find(
    (p) => p.id !== pacto.id && p.jugadores.includes(vista.yo) && p.jugadores.includes(socio),
  );
  // El pacto puede terminar solo mientras se piensa.
  const vigente = vista.pactos.some((p) => p.id === pacto.id);
  const { lealtadPerdidaPorTraicion, rondasSinPactosPorTraicion } = BALANCE.pactos;
  const { umbralRevuelta } = BALANCE.lealtad;
  const enPeligro = Object.values(vista.territorios).filter(
    (t) => t.dueno === vista.yo && t.lealtad - lealtadPerdidaPorTraicion < umbralRevuelta,
  ).length;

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
        {otroPacto
          ? `Se rompe ${pacto.tipo === 'alianza' ? 'la alianza' : 'la no agresión'}, pero seguís teniendo ${otroPacto.tipo === 'alianza' ? 'una alianza' : 'un pacto de no agresión'}: aún no podréis atacaros.`
          : 'El pacto se rompe ahora mismo y podréis atacaros.'}
      </p>
      <p className="mt-3">A cambio:</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        <li>Pierdes {lealtadPerdidaPorTraicion} de lealtad en todos tus territorios.</li>
        {enPeligro > 0 && (
          <li className="text-ocaso">
            {plural(enPeligro, 'territorio quedará', 'territorios quedarán')} por debajo de{' '}
            {umbralRevuelta} de lealtad y puede rebelarse al empezar tu turno.
          </li>
        )}
        <li>
          No podrás firmar pactos hasta que acabe la ronda{' '}
          {vista.ronda + rondasSinPactosPorTraicion}.
        </li>
        <li>Todos los jugadores se enteran.</li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="boton min-h-12 flex-1" onClick={alCerrar}>
          Mantener el pacto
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

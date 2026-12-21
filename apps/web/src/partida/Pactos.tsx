import {
  BALANCE,
  type JugadorId,
  type JugadorVista,
  type OperacionDiplomatica,
  type Pacto,
  type TipoMensajeRapido,
  type TipoPacto,
  type VistaPartida,
} from '@fronteras/shared';
import { useEffect, useRef, useState } from 'react';
import { jugadorDe, Simbolo } from '../jugadores';
import { NOMBRE_PACTO, plural, textoMensajeRapido } from '../textos';

const TIPOS: readonly TipoPacto[] = ['noAgresion', 'alianza'];

const VENTAJAS: Record<TipoPacto, string> = {
  noAgresion: 'No podéis atacaros.',
  alianza: `No podéis atacaros, compartís suministro y sus tropas vecinas os ayudan a defender con un ${BALANCE.pactos.apoyoDefensivo * 100} %.`,
};

interface Props {
  vista: VistaPartida;
  alOperar: (operacion: OperacionDiplomatica) => void;
  alDecir: (tipo: TipoMensajeRapido, destino?: JugadorId) => void;
  ocupado: boolean;
  sinConexion: boolean;
}

export function Pactos({ vista, alOperar, alDecir, ocupado, sinConexion }: Props) {
  const [traicion, setTraicion] = useState<Pacto | null>(null);
  const yo = jugadorDe(vista, vista.yo);
  const activos = vista.jugadores.filter((j) => !j.eliminado);
  const rivales = activos.filter((j) => j.id !== vista.yo);
  const soloDos = activos.length <= BALANCE.pactos.activosSinPactos;
  const vetado = (j: JugadorVista | undefined) =>
    j?.sinPactosHastaRonda != null && j.sinPactosHastaRonda >= vista.ronda;
  const recibidas = vista.propuestas.filter((p) => p.para === vista.yo);
  const ajenos = vista.pactos.filter((p) => !p.jugadores.includes(vista.yo));

  return (
    <div className="grid gap-4">
      <p className="leading-snug">
        {soloDos
          ? 'Quedáis dos jugadores en juego, así que ya no hay pactos.'
          : 'Puedes negociar en cualquier momento, aunque no sea tu turno. Las propuestas son privadas; los pactos firmados los ve todo el mundo.'}
      </p>

      {recibidas.length > 0 && (
        <section aria-label="Propuestas recibidas" className="grid gap-2">
          {recibidas.map((p) => {
            const de = jugadorDe(vista, p.de);
            return (
              <div key={p.id} className="border-2 border-magenta bg-magenta-3 p-2.5">
                <p className="flex items-center gap-1.5">
                  {de && <Simbolo asiento={de.asiento} />}
                  <span>
                    <b>{de?.apodo}</b> te propone: <b>{NOMBRE_PACTO[p.tipo].toLowerCase()}</b>
                  </span>
                </p>
                <p className="leading-snug">
                  {VENTAJAS[p.tipo]} Duraría hasta el final de la ronda{' '}
                  {vista.ronda + BALANCE.pactos.rondasExtra[p.tipo]}. La propuesta caduca al acabar tu
                  próximo turno.
                </p>
                <div className="mt-2 flex gap-2">
                  {[true, false].map((aceptar) => (
                    <button
                      key={String(aceptar)}
                      type="button"
                      className={`boton flex-1 ${aceptar ? 'boton-principal' : ''}`}
                      disabled={ocupado}
                      onClick={() => alOperar({ tipo: 'responder', propuestaId: p.id, aceptar })}
                    >
                      {aceptar ? 'Aceptar' : 'Rechazar'}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {!soloDos && vetado(yo) && (
        <p className="border-l-4 border-magenta bg-magenta-3 px-2.5 py-2">
          Por tu traición no puedes firmar pactos hasta que acabe la ronda{' '}
          {yo?.sinPactosHastaRonda}.
        </p>
      )}

      {!soloDos && (
        <ul className="border-b border-linea">
          {rivales.map((rival) => {
            const pactos = vista.pactos.filter(
              (p) => p.jugadores.includes(vista.yo) && p.jugadores.includes(rival.id),
            );
            return (
              <li key={rival.id} className="border-t border-linea py-2.5">
                <h3 className="flex items-center gap-1.5 text-lg font-bold">
                  <Simbolo asiento={rival.asiento} /> {rival.apodo}
                  {rival.esBot && <span className="font-normal text-tinta-2">Bot</span>}
                </h3>
                {pactos.map((pacto) => (
                  <PactoVigente
                    key={pacto.id}
                    pacto={pacto}
                    yo={vista.yo}
                    ocupado={ocupado}
                    alCancelar={() => alOperar({ tipo: 'cancelar', pactoId: pacto.id })}
                    alTraicionar={() => setTraicion(pacto)}
                  />
                ))}
                {vetado(rival) && (
                  <p className="text-tinta-2">
                    Ha traicionado: no puede firmar pactos hasta que acabe la ronda{' '}
                    {rival.sinPactosHastaRonda}.
                  </p>
                )}
                {!vetado(yo) && !vetado(rival) && (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {TIPOS.filter((tipo) => !pactos.some((p) => p.tipo === tipo)).map((tipo) => {
                      const enviada = vista.propuestas.some(
                        (p) => p.de === vista.yo && p.para === rival.id && p.tipo === tipo,
                      );
                      return (
                        <button
                          key={tipo}
                          type="button"
                          className="boton px-3"
                          disabled={ocupado || enviada}
                          onClick={() =>
                            alOperar({ tipo: 'proponer', para: rival.id, pacto: tipo })
                          }
                        >
                          {enviada ? 'Propuesta enviada' : 'Proponer'}:{' '}
                          {NOMBRE_PACTO[tipo].toLowerCase()}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {ajenos.length > 0 && (
        <section>
          <h3 className="font-bold">Pactos entre los demás</h3>
          <ul>
            {ajenos.map((p) => (
              <li key={p.id}>
                {p.jugadores.map((j) => jugadorDe(vista, j)?.apodo).join(' y ')}:{' '}
                {NOMBRE_PACTO[p.tipo].toLowerCase()} hasta el final de la ronda {p.hastaRonda}
                {p.canceladoPor && ', cancelado'}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!soloDos && (
        <details>
          <summary className="font-bold">Qué da cada pacto</summary>
          {TIPOS.map((tipo) => (
            <p key={tipo} className="mt-1 leading-snug">
              <b>{NOMBRE_PACTO[tipo]}:</b> {VENTAJAS[tipo]} Dura esta ronda y{' '}
              {BALANCE.pactos.rondasExtra[tipo]} más. Solo puedes tener{' '}
              {BALANCE.pactos.maximoPorTipo} de este tipo.
            </p>
          ))}
          <p className="mt-1">Aunque te alíes, solo gana una persona.</p>
        </details>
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

function PactoVigente(props: {
  pacto: Pacto;
  yo: JugadorId;
  ocupado: boolean;
  alCancelar: () => void;
  alTraicionar: () => void;
}) {
  const { pacto, yo, ocupado, alCancelar, alTraicionar } = props;
  return (
    <div className="mt-1.5 border border-tinta bg-agua-2 p-2.5">
      <p>
        <b>{NOMBRE_PACTO[pacto.tipo]}</b> hasta el final de la ronda {pacto.hastaRonda}.{' '}
        {pacto.canceladoPor && (pacto.canceladoPor === yo ? 'Lo has cancelado tú.' : 'Lo ha cancelado.')}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {!pacto.canceladoPor && (
          <button type="button" className="boton px-3" disabled={ocupado} onClick={alCancelar}>
            Cancelar con aviso
          </button>
        )}
        <button
          type="button"
          className="boton border-magenta px-3 text-magenta-2"
          disabled={ocupado}
          onClick={alTraicionar}
        >
          Traicionar…
        </button>
      </div>
      {!pacto.canceladoPor && (
        <p className="mt-1 text-base leading-tight text-tinta-2">
          Cancelar no tiene castigo, pero el pacto sigue{' '}
          {plural(BALANCE.pactos.rondasAviso, 'ronda más', 'rondas más')}.
        </p>
      )}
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
  const otro = jugadorDe(vista, pacto.jugadores.find((j) => j !== vista.yo) ?? vista.yo);
  const { lealtadPerdidaPorTraicion, rondasSinPactosPorTraicion } = BALANCE.pactos;

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (typeof d.showModal === 'function') d.showModal();
    else d.setAttribute('open', '');
    return () => d.close?.();
  }, []);

  return (
    <dialog
      ref={dialogo}
      onCancel={(e) => {
        e.preventDefault();
        alCerrar();
      }}
      aria-labelledby="titulo-traicion"
      className="m-auto w-[min(27rem,calc(100vw-2rem))] border-2 border-tinta bg-papel p-5 text-tinta"
    >
      <h2 id="titulo-traicion" className="text-2xl leading-tight font-black">
        ¿Traicionar a {otro?.apodo}?
      </h2>
      <p className="mt-2">El pacto se rompe ahora mismo y podréis atacaros. A cambio:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>Pierdes {lealtadPerdidaPorTraicion} de lealtad en todos tus territorios.</li>
        <li>
          No podrás firmar pactos durante{' '}
          {plural(rondasSinPactosPorTraicion, 'ronda', 'rondas')}.
        </li>
        <li>Todos los jugadores se enteran.</li>
      </ul>
      <p className="mt-2 text-tinta-2">
        Con menos de {BALANCE.lealtad.umbralRevuelta} de lealtad, un territorio se rebela al empezar
        tu turno.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="boton flex-1" onClick={alCerrar}>
          Mantener el pacto
        </button>
        <button
          type="button"
          className="boton boton-principal flex-1"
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
    props.alDecir(tipo, destino);
    setEnPausa(true);
  };
  const bloqueado = props.bloqueado || enPausa;

  return (
    <section>
      <h3 className="font-bold">Mensajes para todos</h3>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {(['alianza', 'gracias', 'arrepentiras'] as const).map((tipo) => (
          <button
            key={tipo}
            type="button"
            className="boton px-3"
            disabled={bloqueado}
            onClick={() => decir(tipo)}
          >
            {textoMensajeRapido(tipo, null)}
          </button>
        ))}
        {props.rivales.map((rival) => (
          <button
            key={rival.id}
            type="button"
            className="boton px-3"
            disabled={bloqueado}
            onClick={() => decir('cuidado', rival.id)}
          >
            {textoMensajeRapido('cuidado', rival.apodo)}
          </button>
        ))}
      </div>
    </section>
  );
}

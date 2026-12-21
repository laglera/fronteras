import {
  BALANCE,
  type OperacionDiplomatica,
  type Propuesta,
  type VistaPartida,
} from '@fronteras/shared';
import { EtiquetaBot, jugadorDe, Simbolo } from '../jugadores';
import { useConsultas } from '../motor/consultas';
import { NOMBRE_PACTO } from '../textos';
import { IconoPacto } from './Iconos';

interface Props {
  vista: VistaPartida;
  ocupado: boolean;
  alOperar: (operacion: OperacionDiplomatica) => void;
}

/** La propuesta recibida más antigua, sobre el mapa hasta que se responde. */
export function PropuestaRecibida(props: Props & { alVerPactos: () => void }) {
  const { vista, alVerPactos } = props;
  const recibidas = vista.propuestas.filter((p) => p.para === vista.yo);
  const [p] = recibidas;
  const de = p && jugadorDe(vista, p.de);
  return (
    <div aria-live="polite" className="w-full max-w-92 estrecha:max-w-none">
      {p && de && (
        <section
          key={p.id}
          aria-label="Propuesta recibida"
          className="surgir pointer-events-auto rounded-[8px] bg-white p-4 text-noche estrecha:p-3"
        >
          <p className="flex items-center gap-2 text-lg">
            <Simbolo asiento={de.asiento} />
            <b className="min-w-0 truncate">{de.apodo}</b>
            {de.esBot && <EtiquetaBot claro />}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[21px] leading-6 font-bold">
            <IconoPacto tipo={p.tipo} />
            Te propone {NOMBRE_PACTO[p.tipo].toLowerCase()}
          </p>
          <p className="mt-0.5">
            Hasta que acabe la ronda {vista.ronda + BALANCE.pactos.rondasExtra[p.tipo]}.{' '}
            <button
              type="button"
              className="enlace text-noche estrecha:py-2.5"
              onClick={alVerPactos}
            >
              {recibidas.length > 1 ? `Ver las ${recibidas.length} propuestas` : 'Ver detalles'}
            </button>
          </p>
          <BotonesRespuesta {...props} propuesta={p} />
        </section>
      )}
    </div>
  );
}

export function BotonesRespuesta(props: Props & { propuesta: Propuesta }) {
  const { vista, propuesta, ocupado, alOperar } = props;
  const consultas = useConsultas();
  const responder = (aceptar: boolean): OperacionDiplomatica => ({
    tipo: 'responder',
    propuestaId: propuesta.id,
    aceptar,
  });
  const motivo = consultas.comprobarDiplomacia(vista, responder(true));
  return (
    <>
      {motivo && <p className="mt-2 text-[15px]">{motivo.mensaje}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="boton boton-fuego px-3"
          disabled={ocupado || motivo !== null}
          onClick={() => alOperar(responder(true))}
        >
          Aceptar
        </button>
        <button
          type="button"
          className="boton px-3"
          disabled={ocupado}
          onClick={() => alOperar(responder(false))}
        >
          Rechazar
        </button>
      </div>
    </>
  );
}

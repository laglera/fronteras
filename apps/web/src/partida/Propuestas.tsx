import type { OperacionDiplomatica, Propuesta, VistaPartida } from '@fronteras/shared';
import { useConsultas } from '../motor/consultas';

interface Props {
  vista: VistaPartida;
  ocupado: boolean;
  alOperar: (operacion: OperacionDiplomatica) => void;
}

/** Aceptar o rechazar una propuesta. */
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

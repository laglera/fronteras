import type { JugadorVista } from '@fronteras/shared';
import { useEffect, useState, type CSSProperties } from 'react';
import { colorDe, sobreColorDe } from '../jugadores';

/*
 * El recuadro de la barra: en el turno propio, las tropas que quedan por poner; en los demás, las
 * que se ganan por turno.
 */

const colores = (asiento: number): CSSProperties => ({
  background: colorDe(asiento),
  color: sobreColorDe(asiento),
});

/** Cuánto se espera a que el número se quede quieto para decirlo en voz alta. */
const CALMA_MS = 700;

/** El último valor que ha aguantado un momento sin cambiar. */
function useAsentado(valor: number): number | null {
  const [asentado, setAsentado] = useState<number | null>(null);
  useEffect(() => {
    const espera = setTimeout(() => setAsentado(valor), CALMA_MS);
    return () => clearTimeout(espera);
  }, [valor]);
  return asentado;
}

interface PropsTropas {
  asiento: number;
  /** Las que quedan por poner. */
  tropas: number;
  /** Se quiere terminar el turno sin haberlas puesto. */
  senalado: boolean;
  /** Se está enseñando en el mapa dónde ponerlas. */
  pulsado: boolean;
  alPulsar: () => void;
}

export function RecuadroTropas({ asiento, tropas: n, senalado, pulsado, alPulsar }: PropsTropas) {
  const dicho = useAsentado(n);
  const texto = n === 1 ? 'tropa para reforzar' : 'tropas para reforzar';
  return (
    <div className="relative grid" data-senalado={senalado || undefined}>
      {n > 0 ? (
        <button
          type="button"
          className="recuadro"
          data-contador
          style={colores(asiento)}
          aria-pressed={pulsado}
          aria-label={`${n} ${texto}. Enseñar dónde ponerlas`}
          onClick={alPulsar}
        >
          {/* Con otra clave, el número nuevo entra con su animación. */}
          <b key={n}>{n}</b>
          <span>{texto}</span>
        </button>
      ) : (
        <p className="recuadro" data-apagado>
          <span>
            <span aria-hidden="true">✓ </span>Todas colocadas
          </span>
        </p>
      )}
      <span role="status" className="sr-only">
        {dicho !== null &&
          (dicho ? `Te ${dicho === 1 ? 'queda' : 'quedan'} ${dicho} ${dicho === 1 ? 'tropa' : 'tropas'} para reforzar.` : 'Todas colocadas.')}
      </span>
    </div>
  );
}

const VARIACION_MS = 2_200;

/** Lo que acaba de cambiar un número, un momento: «+2» o «−2». Los cambios seguidos se suman. */
function useVariacion(valor: number) {
  const [previo, setPrevio] = useState(valor);
  const [variacion, setVariacion] = useState<{ cuanto: number; vez: number } | null>(null);
  if (previo !== valor) {
    setPrevio(valor);
    const cuanto = (variacion?.cuanto ?? 0) + valor - previo;
    setVariacion(cuanto ? { cuanto, vez: (variacion?.vez ?? 0) + 1 } : null);
  }
  const vez = variacion?.vez;
  useEffect(() => {
    if (vez === undefined) return;
    const espera = setTimeout(() => setVariacion(null), VARIACION_MS);
    return () => clearTimeout(espera);
  }, [vez]);
  return variacion;
}

interface PropsGanas {
  jugador: JugadorVista;
  abierto: boolean;
  /** Enseña de dónde salen. */
  alAbrir: () => void;
}

/** «Ganas +9 por turno», con lo que acaba de cambiar. Al tocarlo se ve de dónde sale. */
export function Ganas({ jugador, abierto, alAbrir, grande }: PropsGanas & { grande?: boolean }) {
  const n = jugador.tropasPorTurno;
  const variacion = useVariacion(n);
  return (
    <button
      type="button"
      className={grande ? 'recuadro' : 'ganas'}
      data-ganas
      aria-expanded={abierto}
      aria-label={`Ganas +${n} por turno. Ver de dónde salen`}
      onClick={alAbrir}
    >
      {grande ? (
        <>
          <span className="ganas-antes">Ganas</span>
          <b>+{n}</b>
          <span>por turno</span>
        </>
      ) : (
        <>
          <span>Ganas</span> <b>+{n}</b> <span>por turno</span>
        </>
      )}
      {variacion && (
        <span key={variacion.vez} className="variacion" data-menos={variacion.cuanto < 0 || undefined}>
          {variacion.cuanto > 0 ? `+${variacion.cuanto}` : `−${-variacion.cuanto}`}
        </span>
      )}
    </button>
  );
}

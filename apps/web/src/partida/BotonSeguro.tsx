import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/** Un segundo toque dentro de este tiempo es el final de un doble clic. */
const MARGEN_DOBLE_CLIC_MS = 500;

interface Props {
  /** Qué hace el botón. Si cambia tras pulsarlo, ignora un momento los toques. */
  asunto: string;
  ocupado?: boolean;
  /** Se ve apagado, pero al pulsarlo explica por qué. */
  apagado?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Con él se confirma lo elegido: es adonde va quien usa el teclado. */
  'data-confirma'?: boolean;
  'data-tono'?: string;
  'data-motivo'?: string;
  alPulsar: () => void;
  children: ReactNode;
}

/**
 * Botón que cambia de función sin moverse de sitio. Pulsar dos veces «Mover» no debe terminar el
 * turno. Ocupado sigue recibiendo el foco, para no perderlo mientras se espera la respuesta.
 */
export function BotonSeguro({
  asunto,
  ocupado,
  apagado,
  className = '',
  alPulsar,
  children,
  ...resto
}: Props) {
  const anterior = useRef(asunto);
  const pulsado = useRef(false);
  const desde = useRef(0);
  useLayoutEffect(() => {
    if (anterior.current === asunto) return;
    anterior.current = asunto;
    if (pulsado.current) desde.current = Date.now() + MARGEN_DOBLE_CLIC_MS;
    pulsado.current = false;
  }, [asunto]);
  return (
    <button
      type="button"
      {...resto}
      aria-disabled={ocupado || apagado || undefined}
      className={`boton ${className}`}
      onClick={() => {
        if (ocupado || Date.now() < desde.current) return;
        pulsado.current = true;
        alPulsar();
      }}
    >
      {children}
    </button>
  );
}

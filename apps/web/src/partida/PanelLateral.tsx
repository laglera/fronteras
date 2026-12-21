import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconoCerrar } from './Iconos';

interface Props {
  titulo: string;
  /** Píxeles que ocupan las barras. En un móvil, el panel tapa la de abajo. */
  arriba: number;
  abajo: number;
  alCerrar: () => void;
  children: ReactNode;
}

/** Panel que se abre sobre el mapa y devuelve el foco a donde estaba al cerrarse. */
export function PanelLateral({ titulo, arriba, abajo, alCerrar, children }: Props) {
  const id = useId();
  const encabezado = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const anterior = document.activeElement;
    encabezado.current?.focus({ preventScroll: true });
    return () => {
      if (anterior instanceof HTMLElement && anterior.isConnected)
        anterior.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside
      aria-labelledby={id}
      className="entrar-lateral absolute right-0 z-30 flex w-105 max-w-full flex-col bg-noche shadow-[-1px_0_0_var(--color-noche-3)] estrecha:bottom-0! estrecha:w-full"
      style={{ top: arriba, bottom: abajo }}
    >
      <div className="flex items-center justify-between pt-3 pr-3 pl-6 estrecha:pl-4">
        <h2
          id={id}
          ref={encabezado}
          tabIndex={-1}
          className="text-[25px] font-bold focus:shadow-none focus:outline-none"
        >
          {titulo}
        </h2>
        <button type="button" className="boton size-11 px-0" aria-label="Cerrar" onClick={alCerrar}>
          <IconoCerrar />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-3 pb-6 estrecha:px-4">
        {children}
      </div>
    </aside>
  );
}

import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';
import { usePantallaEstrecha } from '../ganchos';

const ALTO_PLEGADA = 60;
const PARTE_MAXIMA = 0.55;
const UMBRAL_TIRON = 24;

interface Props {
  ref: Ref<HTMLElement>;
  /** Al cambiar, la hoja se despliega para enseñar lo nuevo. */
  asunto: string;
  children: ReactNode;
  /** Botones que están siempre a la vista. */
  fijos: ReactNode;
}

/** Barra de órdenes. En un móvil es una hoja que se pliega tirando de ella o con su botón. */
export function BarraInferior({ ref, asunto, children, fijos }: Props) {
  const estrecha = usePantallaEstrecha();
  const contenido = useRef<HTMLDivElement>(null);
  const [abierta, setAbierta] = useState(true);
  const [tiron, setTiron] = useState<number | null>(null);
  const agarre = useRef<{ y: number; alto: number; movido: boolean } | null>(null);
  useEffect(() => setAbierta(true), [asunto]);

  const plegada = estrecha && !abierta && tiron === null;
  const altoMaximo = () =>
    Math.min(contenido.current?.scrollHeight ?? 0, window.innerHeight * PARTE_MAXIMA);

  const agarrar = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const alto = contenido.current?.getBoundingClientRect().height ?? 0;
      agarre.current = { y: e.clientY, alto, movido: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const a = agarre.current;
      if (!a) return;
      const dy = e.clientY - a.y;
      if (!a.movido && Math.abs(dy) < 6) return;
      a.movido = true;
      setTiron(Math.min(altoMaximo(), Math.max(0, a.alto - dy)));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const a = agarre.current;
      const dy = a ? e.clientY - a.y : 0;
      if (a?.movido && Math.abs(dy) > UMBRAL_TIRON) setAbierta(dy < 0);
      setTiron(null);
    },
    onPointerCancel: () => {
      agarre.current = null;
      setTiron(null);
    },
    onClick: () => {
      // Tras un tirón ya se ha decidido; con un toque o con el teclado, se alterna.
      if (!agarre.current?.movido) setAbierta(!abierta);
      agarre.current = null;
    },
  };

  return (
    <section
      ref={ref}
      aria-label="Órdenes y situación"
      className="absolute inset-x-0 bottom-0 z-20 grid min-h-36.5 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-9 bg-noche px-6 py-4 estrecha:block estrecha:min-h-0 estrecha:rounded-t-2xl estrecha:px-4 estrecha:pt-0 estrecha:pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {estrecha && (
        <button
          type="button"
          aria-expanded={abierta}
          aria-label={abierta ? 'Plegar el panel' : 'Desplegar el panel'}
          className="-mx-4 flex h-11 w-[calc(100%+2rem)] touch-none items-center justify-center focus-visible:-outline-offset-4"
          {...agarrar}
        >
          <span className="h-1.5 w-12 rounded-full bg-humo" />
        </button>
      )}
      <div
        ref={contenido}
        inert={plegada}
        className="min-w-0 estrecha:overflow-y-auto estrecha:overscroll-contain estrecha:pb-3"
        style={
          estrecha
            ? {
                maxHeight: `${PARTE_MAXIMA * 100}dvh`,
                height: tiron ?? (plegada ? ALTO_PLEGADA : undefined),
                overflow: plegada ? 'hidden' : undefined,
              }
            : undefined
        }
      >
        {children}
      </div>
      <div className="grid w-41 gap-2 estrecha:w-full estrecha:auto-cols-fr estrecha:grid-flow-col">
        {fijos}
      </div>
    </section>
  );
}

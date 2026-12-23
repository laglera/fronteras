import type { ReactNode, Ref } from 'react';

interface Props {
  ref: Ref<HTMLElement>;
  textoRef: Ref<HTMLDivElement>;
  /** De quién es el turno. */
  pasos?: ReactNode;
  titulo: ReactNode;
  detalle?: ReactNode;
  principal?: ReactNode;
  secundario?: ReactNode;
  alianzas: ReactNode;
  /** Si la hay, ocupa el sitio de todo lo demás. */
  tarjeta?: ReactNode;
}

/** Qué se espera de quien juega y con qué se confirma. Las órdenes se dan en el mapa. */
export function BarraInferior({ ref, tarjeta, ...p }: Props) {
  return (
    <section
      ref={ref}
      aria-label="Órdenes y situación"
      className={`${tarjeta ? 'barra-tarjeta' : 'barra'} absolute inset-x-0 bottom-0 z-20 bg-noche estrecha:rounded-t-2xl`}
    >
      {tarjeta || <Contenido {...p} />}
    </section>
  );
}

function Contenido(p: Omit<Props, 'ref' | 'tarjeta'>) {
  return (
    <>
      <div className="self-center [grid-area:pasos]">{p.pasos}</div>
      <div
        ref={p.textoRef}
        tabIndex={-1}
        className="min-w-0 self-center [grid-area:texto] focus:shadow-none focus:outline-none"
      >
        <h2
          aria-live="polite"
          className="text-[25px] leading-7 font-bold estrecha:text-[19px] estrecha:leading-[23px] baja:text-[17px] baja:leading-5"
        >
          {p.titulo}
        </h2>
        {p.detalle && (
          <div
            aria-live="polite"
            className="mt-0.5 text-[17px] leading-[21px] text-niebla estrecha:text-[15px] estrecha:leading-[18px]"
          >
            {p.detalle}
          </div>
        )}
      </div>
      <div className="grid [grid-area:principal]">{p.principal}</div>
      <div className="grid [grid-area:alianzas]">{p.alianzas}</div>
      <div className="grid [grid-area:secundario]">{p.secundario}</div>
    </>
  );
}

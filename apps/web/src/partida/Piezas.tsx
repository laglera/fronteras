import type { ReactNode } from 'react';

/** Titular y explicación de la barra inferior. */
export function Mensaje({ titulo, children }: { titulo: ReactNode; children?: ReactNode }) {
  return (
    <div className="min-w-60 flex-1 estrecha:min-w-0 estrecha:basis-full" aria-live="polite">
      <h2 className="text-[27px] leading-8 font-bold estrecha:text-[22px] estrecha:leading-7">
        {titulo}
      </h2>
      {children && (
        <div className="mt-1 max-w-160 text-lg leading-[22px] text-niebla estrecha:text-base estrecha:leading-snug">
          {children}
        </div>
      )}
    </div>
  );
}

/** Fila de la barra inferior: lo que cambia según lo que se esté haciendo. */
export function Fila({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-x-9 gap-y-3 estrecha:gap-x-4">
      {children}
    </div>
  );
}

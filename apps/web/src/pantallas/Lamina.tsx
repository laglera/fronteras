import type { ReactNode } from 'react';
import { Noche } from '../mapa/Noche';

/** Composición de las pantallas fuera del tablero: panel a la izquierda y mundo a la derecha. */
export function Lamina({ children, mapa }: { children: ReactNode; mapa?: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-noche ancha:grid-cols-[500px_minmax(0,1fr)] ancha:grid-rows-none max-[1100px]:ancha:grid-cols-[420px_minmax(0,1fr)]">
      <div className="relative h-44 overflow-hidden ancha:order-last ancha:sticky ancha:top-0 ancha:h-dvh">
        {mapa ?? <Noche />}
      </div>
      <div className="flex flex-col px-5 pt-6 pb-8 ancha:px-12 ancha:pt-13 ancha:pb-16">
        {children}
      </div>
    </main>
  );
}

export function Titulo({ children }: { children: ReactNode }) {
  return <h1 className="text-[40px] leading-[1.05] font-bold tracking-[-0.02em]">{children}</h1>;
}

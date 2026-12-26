import { useRef } from 'react';
import { columnaReal, ladoTesela, useGiro } from './giro';

/** Lo que mide en píxeles cada versión de una tesela. */
const TAMANOS = { normal: 540, grande: 1080 } as const;
/** Cuánto se puede estirar la normal antes de que se note. */
const ESTIRON = 1.15;

const desdeHasta = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** El mundo de noche, que gira solo, para las pantallas previas a la partida. Empieza en Europa. */
export function Noche() {
  const marco = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const { hueco, teselas, gestos } = useGiro(marco, capa);
  const lado = hueco ? ladoTesela(hueco) : 0;
  const cual = lado * window.devicePixelRatio > TAMANOS.normal * ESTIRON ? 'grande' : 'normal';

  return (
    <div
      ref={marco}
      aria-hidden="true"
      className="absolute inset-0 cursor-grab [touch-action:pan-y_pinch-zoom] overflow-hidden bg-[#0c1a34] select-none active:cursor-grabbing"
      {...gestos}
    >
      <div ref={capa} className="pointer-events-none absolute top-0 left-0 will-change-transform">
        {teselas &&
          desdeHasta(teselas.f1, teselas.f2).flatMap((f) =>
            desdeHasta(teselas.c1, teselas.c2).map((c) => (
              <img
                key={`${c}-${f}`}
                src={`/fondos/noche/${columnaReal(c)}-${f}-${TAMANOS[cual]}.webp`}
                alt=""
                draggable={false}
                decoding="async"
                className="absolute max-w-none opacity-0 transition-opacity duration-300"
                style={{
                  left: c * lado,
                  top: f * lado,
                  width: lado,
                  height: lado,
                }}
                onLoad={(e) => (e.currentTarget.style.opacity = '1')}
              />
            )),
          )}
      </div>
    </div>
  );
}

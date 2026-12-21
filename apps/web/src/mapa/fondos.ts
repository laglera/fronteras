import { useEffect, useState } from 'react';

/** Único sitio donde se eligen los fondos. Cubren el lienzo completo, de 1440 × 900. */
export const FONDOS = { dia: '/fondos/dia.webp', noche: '/fondos/noche.webp' } as const;

/** Dirección del fondo cuando ya se puede dibujar. Hasta entonces, o si falla, null: fondo liso. */
export function useFondo(cual: keyof typeof FONDOS): string | null {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const imagen = new Image();
    imagen.onload = () => setListo(true);
    imagen.src = FONDOS[cual];
    return () => {
      imagen.onload = null;
    };
  }, [cual]);
  return listo ? FONDOS[cual] : null;
}

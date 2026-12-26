import { useEffect, useState } from 'react';

/** El fondo del tablero. Cubre el lienzo completo, de 1440 × 900. El de noche está en Noche.tsx. */
const DIA = '/fondos/dia.webp';

/** Dirección del fondo cuando ya se puede dibujar. Hasta entonces, o si falla, null: fondo liso. */
export function useFondo(): string | null {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    const imagen = new Image();
    imagen.onload = () => setListo(true);
    imagen.src = DIA;
    return () => {
      imagen.onload = null;
    };
  }, []);
  return listo ? DIA : null;
}

import { useEffect, useState } from 'react';

/** Un segundo como mucho. Se salta al tocar. */
const RECOGIDA_MS = 1_000;

/** Al empezar cada turno propio, un momento. No al volver a entrar en uno empezado. */
export function useRecogiendo(numero: number, mio: boolean): boolean {
  const [visto, setVisto] = useState(mio ? numero : null);
  const [recogiendo, setRecogiendo] = useState(false);
  if (mio && visto !== numero) {
    setVisto(numero);
    setRecogiendo(true);
  }
  useEffect(() => {
    if (!recogiendo) return;
    const quitar = () => setRecogiendo(false);
    const espera = setTimeout(quitar, RECOGIDA_MS);
    window.addEventListener('pointerdown', quitar);
    window.addEventListener('keydown', quitar);
    return () => {
      clearTimeout(espera);
      window.removeEventListener('pointerdown', quitar);
      window.removeEventListener('keydown', quitar);
    };
  }, [recogiendo]);
  return recogiendo;
}

import { useEffect, useState, useSyncExternalStore } from 'react';

const CONSULTA_ESTRECHA = '(max-width: 760px), (max-height: 500px)';

function suscribirAncho(alCambiar: () => void) {
  const consulta = window.matchMedia?.(CONSULTA_ESTRECHA);
  consulta?.addEventListener('change', alCambiar);
  return () => consulta?.removeEventListener('change', alCambiar);
}

export const usePantallaEstrecha = () =>
  useSyncExternalStore(
    suscribirAncho,
    () => window.matchMedia?.(CONSULTA_ESTRECHA).matches ?? false,
  );

/** Segundos hasta `finMs` según el reloj del servidor; null si no hay límite. */
export function useSegundos(finMs: number | null, desfaseMs: number): number | null {
  const calcular = () =>
    finMs === null ? null : Math.max(0, Math.ceil((finMs - Date.now() - desfaseMs) / 1000));
  const [, repintar] = useState(0);
  useEffect(() => {
    if (finMs === null) return;
    const intervalo = setInterval(() => repintar((n) => n + 1), 250);
    return () => clearInterval(intervalo);
  }, [finMs]);
  return calcular();
}

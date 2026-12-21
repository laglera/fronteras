import { useSyncExternalStore } from 'react';

const oyentes = new Set<() => void>();

function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  window.addEventListener('popstate', alCambiar);
  return () => {
    oyentes.delete(alCambiar);
    window.removeEventListener('popstate', alCambiar);
  };
}

export function navegar(ruta: string): void {
  window.history.pushState(null, '', ruta);
  window.scrollTo?.(0, 0);
  for (const avisar of oyentes) avisar();
}

export const useRuta = () => useSyncExternalStore(suscribir, () => window.location.pathname);

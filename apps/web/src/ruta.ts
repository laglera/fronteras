import { useSyncExternalStore } from 'react';

export const RUTA_ALEATORIA = '/aleatoria';

const oyentes = new Set<() => void>();

function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  window.addEventListener('popstate', alCambiar);
  return () => {
    oyentes.delete(alCambiar);
    window.removeEventListener('popstate', alCambiar);
  };
}

/** Con `reemplazar`, «Atrás» no vuelve a la pantalla que se deja. */
export function navegar(ruta: string, { reemplazar = false } = {}): void {
  window.history[reemplazar ? 'replaceState' : 'pushState'](null, '', ruta);
  window.scrollTo?.(0, 0);
  for (const avisar of oyentes) avisar();
}

export const useRuta = () => useSyncExternalStore(suscribir, () => window.location.pathname);

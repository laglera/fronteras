import type { TipoPacto } from '@fronteras/shared';

/** Alianza: dos anillos unidos. No agresión: un escudo. */
export function IconoPacto({ tipo }: { tipo: TipoPacto }) {
  return (
    <svg
      viewBox="0 0 20 16"
      width="20"
      height="16"
      aria-hidden="true"
      className="shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
    >
      {tipo === 'alianza' ? (
        <>
          <circle cx="7" cy="8" r="5" />
          <circle cx="13" cy="8" r="5" />
        </>
      ) : (
        <path d="M10 1.5 16 3.5v4c0 3.5-2.5 5.800-6 7-3.5-1.200-6-3.5-6-7v-4Z" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function IconoCerrar() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M2.5 2.5l11 11m0-11-11 11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

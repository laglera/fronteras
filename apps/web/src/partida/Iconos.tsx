/** Dos anillos unidos. */
export function IconoAlianza() {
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
      <circle cx="7" cy="8" r="5" />
      <circle cx="13" cy="8" r="5" />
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

/** Una persona: la población de un territorio. */
export function IconoPoblacion() {
  return (
    <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" fill="currentColor">
      <circle cx="6" cy="3.2" r="2.7" />
      <path d="M.8 12c0-3.200 2-5 5.200-5s5.200 1.800 5.200 5Z" />
    </svg>
  );
}

/** Los puntos con los que el mapa une dos territorios por mar. */
export function IconoRuta() {
  return (
    <svg viewBox="0 0 26 16" width="26" height="16" aria-hidden="true">
      <path d="M3 8h20" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="0 6.66" />
    </svg>
  );
}

/** El triángulo blanco de las fronteras que no se pueden cruzar. */
export function IconoFronteraCerrada() {
  return (
    <svg viewBox="0 0 16 15" width="16" height="15" aria-hidden="true">
      <path d="M8 2 15 13H1Z" fill="#fff" stroke="#0a1a2c" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

const trazo = {
  viewBox: '0 0 24 24',
  width: 24,
  height: 24,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

export const IconoMundo = () => (
  <svg {...trazo}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c3 2.6 4.2 5.6 4.2 9s-1.2 6.4-4.2 9c-3-2.6-4.2-5.6-4.2-9S9 5.6 12 3Z" />
  </svg>
);

/** Volver al encuadre de los territorios propios. */
export const IconoMiZona = () => (
  <svg {...trazo}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    <circle cx="12" cy="12" r="2" fill="currentColor" />
  </svg>
);

/** La crónica: una lista de lo ocurrido. */
export const IconoCronica = () => (
  <svg {...trazo}>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </svg>
);

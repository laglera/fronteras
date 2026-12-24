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

/** Los puntos con los que el mapa une dos territorios por mar. */
export function IconoRuta() {
  return (
    <svg viewBox="0 0 26 16" width="26" height="16" aria-hidden="true">
      <path d="M3 8h20" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeDasharray="0 6.66" />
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

const menudo = { ...trazo, width: 20, height: 20, strokeWidth: 2.6 } as const;

/** Un altavoz; tachado si no se oye nada. */
export const IconoSonido = ({ apagado }: { apagado: boolean }) => (
  <svg {...trazo}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
    {apagado ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9a4.2 4.2 0 010 6M18.3 6.2a8.2 8.2 0 010 11.6" />}
  </svg>
);

/** Un más: poner ahí tropas nuevas. */
export const IconoReforzar = () => (
  <svg {...menudo}>
    <path d="M12 4v16M4 12h16" />
  </svg>
);

export const IconoMenos = () => (
  <svg {...menudo}>
    <path d="M4 12h16" />
  </svg>
);

/** Una marca de hecho: confirmar. */
export const IconoConfirmar = () => (
  <svg {...menudo}>
    <path d="M4 13l5 5L20 6" />
  </svg>
);

/** Hay una lista que se abre. */
export const IconoLista = () => (
  <svg {...menudo} width={14} height={14}>
    <path d="M4 8l8 8 8-8" />
  </svg>
);

/** De un sitio a otro. */
export const IconoMover = () => (
  <svg {...menudo}>
    <path d="M3 12h17M13 5l7 7-7 7" />
  </svg>
);

/** Una bandera clavada. */
export const IconoConquistar = () => (
  <svg {...menudo}>
    <path d="M6 21V3" />
    <path d="M6 4h13l-3.5 4.5L19 13H6Z" fill="currentColor" />
  </svg>
);

/** Los dos anillos de la alianza, partidos por una raya. */
export const IconoTraicion = () => (
  <svg {...menudo}>
    <circle cx="7.5" cy="12" r="5" />
    <circle cx="16.5" cy="12" r="5" />
    <path d="M15.5 2.5 8.5 21.5" />
  </svg>
);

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

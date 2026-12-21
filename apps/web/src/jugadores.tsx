import type { JugadorId, VistaPartida } from '@fronteras/shared';

/** Cada asiento tiene siempre el mismo color y el mismo símbolo. */
const COLORES = [
  'var(--color-j0)',
  'var(--color-j1)',
  'var(--color-j2)',
  'var(--color-j3)',
] as const;

/** Color del texto que se lee sobre el de cada asiento. */
const SOBRE_COLOR = ['#fff', '#fff', '#fff', 'var(--color-noche)'] as const;

const NOMBRES_SIMBOLO = ['triángulo', 'círculo', 'rombo', 'cruz'] as const;

const FORMAS = [
  'M8 1.5 15 14H1Z',
  'M8 1.2a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 1 1 8 1.2Z',
  'M8 .6 15.4 8 8 15.4.6 8Z',
  'M5.4 1.2h5.2v4.2h4.2v5.2h-4.2v4.2H5.4v-4.2H1.2V5.4h4.2Z',
] as const;

export const colorDe = (asiento: number) => COLORES[asiento] ?? 'var(--color-neutral)';
export const sobreColorDe = (asiento: number) => SOBRE_COLOR[asiento] ?? 'var(--color-noche)';
export const nombreSimbolo = (asiento: number) => NOMBRES_SIMBOLO[asiento] ?? '';

interface PropsSimbolo {
  asiento: number;
  tamano?: number;
  /** `plano`: del color del texto y sin borde, para ponerlo sobre el color del jugador. */
  plano?: boolean;
}

export function Simbolo({ asiento, tamano = 20, plano = false }: PropsSimbolo) {
  return (
    <svg
      viewBox="-1.5 -1.5 19 19"
      width={tamano}
      height={tamano}
      aria-hidden="true"
      className="inline-block shrink-0"
    >
      <path
        d={FORMAS[asiento]}
        fill={plano ? 'currentColor' : colorDe(asiento)}
        stroke={plano ? 'none' : '#fff'}
        strokeWidth="1.8"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
}

export const jugadorDe = (vista: VistaPartida, id: JugadorId | null) =>
  id === null ? undefined : vista.jugadores.find((j) => j.id === id);

/** Etiqueta que llevan siempre los bots. */
export function EtiquetaBot({ claro = false }: { claro?: boolean }) {
  return (
    <span
      className={`shrink-0 rounded-[4px] px-1.5 py-px text-[13px] leading-snug font-bold ${claro ? 'bg-noche text-white' : 'bg-niebla text-noche'}`}
    >
      Bot
    </span>
  );
}

/** Contenido SVG del símbolo, en un cuadro de 16 × 16. */
export function FormaSimbolo({ asiento }: { asiento: number }) {
  return <path d={FORMAS[asiento]} fill={colorDe(asiento)} stroke="#fff" strokeWidth="1.3" />;
}

/** Símbolo y nombre, siempre juntos. */
export function Jugador({ vista, id }: { vista: VistaPartida; id: JugadorId }) {
  const jugador = jugadorDe(vista, id);
  if (!jugador) return null;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 align-bottom">
      <Simbolo asiento={jugador.asiento} />
      <b className="truncate">{id === vista.yo ? 'Tú' : jugador.apodo}</b>
    </span>
  );
}

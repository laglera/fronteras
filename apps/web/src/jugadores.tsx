import type { JugadorId, VistaPartida } from '@fronteras/shared';

/** Cada asiento tiene siempre el mismo color y el mismo símbolo. */
export const COLORES = [
  'var(--color-j0)',
  'var(--color-j1)',
  'var(--color-j2)',
  'var(--color-j3)',
] as const;

const NOMBRES_SIMBOLO = ['triángulo', 'círculo', 'rombo', 'cruz'] as const;

const FORMAS = [
  'M8 1.5 15 14H1Z',
  'M8 1.2a6.8 6.8 0 1 1 0 13.6A6.8 6.8 0 1 1 8 1.2Z',
  'M8 .6 15.4 8 8 15.4.6 8Z',
  'M5.4 1.2h5.2v4.2h4.2v5.2h-4.2v4.2H5.4v-4.2H1.2V5.4h4.2Z',
] as const;

export const colorDe = (asiento: number) => COLORES[asiento] ?? 'var(--color-borde)';
export const nombreSimbolo = (asiento: number) => NOMBRES_SIMBOLO[asiento] ?? '';

/** Contenido SVG del símbolo, en un cuadro de 16 × 16. */
export function FormaSimbolo({ asiento }: { asiento: number }) {
  return (
    <path
      d={FORMAS[asiento]}
      fill={colorDe(asiento)}
      stroke="var(--color-tinta)"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  );
}

export function Simbolo({ asiento, tamano = 18 }: { asiento: number; tamano?: number }) {
  return (
    <svg
      viewBox="-1 -1 18 18"
      width={tamano}
      height={tamano}
      aria-hidden="true"
      className="inline-block shrink-0"
    >
      <FormaSimbolo asiento={asiento} />
    </svg>
  );
}

export const jugadorDe = (vista: VistaPartida, id: JugadorId) =>
  vista.jugadores.find((j) => j.id === id);

export function nombreDe(vista: VistaPartida, id: JugadorId | null): string {
  if (id === null) return 'los neutrales';
  if (id === vista.yo) return 'ti';
  return jugadorDe(vista, id)?.apodo ?? 'alguien';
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

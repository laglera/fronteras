import { useState, type KeyboardEvent } from 'react';

interface Props {
  etiqueta: string;
  valor: number;
  minimo: number;
  maximo: number;
  alCambiar: (valor: number) => void;
}

/** El número del centro de la rueda. También se puede escribir o cambiar con las flechas. */
export function Cantidad({ etiqueta, valor, minimo, maximo, alCambiar }: Props) {
  // Lo que se lleva escrito mientras no llega al mínimo. Si el valor cambia por otro lado, no cuenta.
  const [borrador, setBorrador] = useState<{ texto: string; valor: number } | null>(null);
  const cambiar = (n: number) => {
    setBorrador(null);
    alCambiar(Math.min(maximo, Math.max(minimo, n)));
  };
  const alPulsar = (e: KeyboardEvent) => {
    const saltos: Record<string, number> = {
      ArrowUp: valor + 1,
      ArrowDown: valor - 1,
      PageUp: valor + 5,
      PageDown: valor - 5,
      Home: minimo,
      End: maximo,
    };
    const n = saltos[e.key];
    if (n === undefined) return;
    e.preventDefault();
    cambiar(n);
  };
  return (
    <input
      role="spinbutton"
      inputMode="numeric"
      aria-label={etiqueta}
      aria-valuenow={valor}
      aria-valuemin={minimo}
      aria-valuemax={maximo}
      value={borrador?.valor === valor ? borrador.texto : valor}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const cifras = e.target.value.replace(/\D/g, '').slice(0, 3);
        if (Number(cifras) >= minimo) cambiar(Number(cifras));
        else setBorrador({ texto: cifras, valor });
      }}
      onBlur={() => setBorrador(null)}
      onKeyDown={alPulsar}
    />
  );
}

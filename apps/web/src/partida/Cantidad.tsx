import { useState, type KeyboardEvent } from 'react';
import { tropas } from '../textos';

interface Props {
  etiqueta: string;
  valor: number;
  minimo?: number;
  maximo: number;
  alCambiar: (valor: number) => void;
}

/** Número grande con un botón a cada lado. También se puede escribir o usar las flechas. */
export function Cantidad({ etiqueta, valor, minimo = 1, maximo, alCambiar }: Props) {
  // Solo mientras se escribe un número que aún no llega al mínimo.
  const [texto, setTexto] = useState<string | null>(null);
  const cambiar = (n: number) => {
    setTexto(null);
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
    <div role="group" aria-label={etiqueta} className="flex shrink-0 items-center gap-1.5">
      <Boton nombre="Una menos" signo="−" inactivo={valor <= minimo} alPulsar={() => cambiar(valor - 1)} />
      <div className="w-21 text-center estrecha:w-19">
        <input
          role="spinbutton"
          inputMode="numeric"
          aria-label={etiqueta}
          aria-valuenow={valor}
          aria-valuemin={minimo}
          aria-valuemax={maximo}
          value={texto ?? valor}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const cifras = e.target.value.replace(/\D/g, '').slice(0, 3);
            if (Number(cifras) >= minimo) cambiar(Number(cifras));
            else setTexto(cifras);
          }}
          onBlur={() => setTexto(null)}
          onKeyDown={alPulsar}
          className="block w-full rounded-[4px] bg-transparent text-center text-5xl leading-11 font-bold estrecha:h-7 estrecha:text-[32px] estrecha:leading-7"
        />
        <p className="text-base leading-tight whitespace-nowrap estrecha:text-[14px] estrecha:leading-4">
          de {tropas(maximo)}
        </p>
      </div>
      <Boton nombre="Una más" signo="+" inactivo={valor >= maximo} alPulsar={() => cambiar(valor + 1)} />
    </div>
  );
}

// `aria-disabled` y no `disabled`: al llegar al tope, el foco del teclado no se pierde.
function Boton(p: { nombre: string; signo: string; inactivo: boolean; alPulsar: () => void }) {
  return (
    <button
      type="button"
      aria-label={p.nombre}
      aria-disabled={p.inactivo}
      onClick={() => !p.inactivo && p.alPulsar()}
      className="boton size-12 px-0 text-2xl estrecha:size-11"
    >
      {p.signo}
    </button>
  );
}

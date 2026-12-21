import { useState, type KeyboardEvent } from 'react';

interface Props {
  etiqueta: string;
  valor: number;
  maximo: number;
  alCambiar: (valor: number) => void;
}

/** Número grande con un botón a cada lado. También se puede escribir o usar las flechas. */
export function Cantidad({ etiqueta, valor, maximo, alCambiar }: Props) {
  // Solo mientras se borra para escribir otro número.
  const [texto, setTexto] = useState<'' | null>(null);
  const cambiar = (n: number) => {
    setTexto(null);
    alCambiar(Math.min(maximo, Math.max(1, n)));
  };
  const alPulsar = (e: KeyboardEvent) => {
    const saltos: Record<string, number> = {
      ArrowUp: valor + 1,
      ArrowDown: valor - 1,
      PageUp: valor + 5,
      PageDown: valor - 5,
      Home: 1,
      End: maximo,
    };
    const n = saltos[e.key];
    if (n === undefined) return;
    e.preventDefault();
    cambiar(n);
  };
  return (
    <div role="group" aria-label={etiqueta} className="flex shrink-0 items-center gap-4 estrecha:-order-1 estrecha:gap-3">
      <Boton nombre="Una menos" signo="−" inactivo={valor <= 1} alPulsar={() => cambiar(valor - 1)} />
      <div className="w-19 text-center">
        <input
          role="spinbutton"
          inputMode="numeric"
          aria-label={etiqueta}
          aria-valuenow={valor}
          aria-valuemin={1}
          aria-valuemax={maximo}
          value={texto === '' ? texto : valor}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const cifras = e.target.value.replace(/\D/g, '').slice(0, 3);
            if (Number(cifras) > 0) cambiar(Number(cifras));
            else setTexto('');
          }}
          onBlur={() => setTexto(null)}
          onKeyDown={alPulsar}
          className="block w-full rounded-[4px] bg-transparent text-center text-[56px] leading-[54px] font-bold estrecha:text-5xl estrecha:leading-11"
        />
        <p className="text-[17px] leading-tight whitespace-nowrap estrecha:text-[15px]">
          de {maximo} {maximo === 1 ? 'tropa' : 'tropas'}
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
      className="boton size-12 px-0 text-2xl aria-disabled:cursor-default aria-disabled:text-humo aria-disabled:hover:bg-noche-2"
    >
      {p.signo}
    </button>
  );
}

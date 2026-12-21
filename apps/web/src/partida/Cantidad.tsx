import { useId } from 'react';

interface Props {
  etiqueta: string;
  valor: number;
  maximo: number;
  alCambiar: (valor: number) => void;
}

export function Cantidad({ etiqueta, valor, maximo, alCambiar }: Props) {
  const id = useId();
  const cambiar = (n: number) => alCambiar(Math.min(maximo, Math.max(1, n)));
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="font-bold">
          {etiqueta}
        </label>
        <output htmlFor={id}>
          <b className="text-2xl leading-none font-black">{valor}</b> de {maximo}
        </output>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="boton w-11 px-0 text-2xl"
          aria-label="Una menos"
          disabled={valor <= 1}
          onClick={() => cambiar(valor - 1)}
        >
          −
        </button>
        <input
          id={id}
          type="range"
          min={1}
          max={maximo}
          value={valor}
          onChange={(e) => cambiar(Number(e.target.value))}
          className="h-11 min-w-0 flex-1"
        />
        <button
          type="button"
          className="boton w-11 px-0 text-2xl"
          aria-label="Una más"
          disabled={valor >= maximo}
          onClick={() => cambiar(valor + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

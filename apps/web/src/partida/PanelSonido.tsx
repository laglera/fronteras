import { useId } from 'react';
import { cambiarCanal, usePreferencias, type Canal } from '../sonido/preferencias';

/** Qué se oye y a qué volumen. */
export function PanelSonido({ alVerCreditos }: { alVerCreditos: () => void }) {
  const { musica, efectos } = usePreferencias();
  return (
    <div className="grid gap-6 text-lg">
      <Control
        nombre="Música"
        volumenDe="Volumen de la música"
        canal={musica}
        alCambiar={(cambios) => cambiarCanal('musica', cambios)}
      />
      <Control
        nombre="Efectos"
        volumenDe="Volumen de los efectos"
        canal={efectos}
        alCambiar={(cambios) => cambiarCanal('efectos', cambios)}
      />
      <button type="button" className="boton w-full" onClick={alVerCreditos}>
        Créditos
      </button>
    </div>
  );
}

function Control(props: {
  nombre: string;
  volumenDe: string;
  canal: Canal;
  alCambiar: (cambios: Partial<Canal>) => void;
}) {
  const { nombre, volumenDe, canal, alCambiar } = props;
  const id = useId();
  const porcentaje = Math.round(canal.volumen * 100);
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <b>{nombre}</b>
        <span className="flex items-center gap-2.5">
          <span aria-hidden="true" className="text-base text-niebla">
            {canal.encendido ? 'Sí' : 'No'}
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label={nombre}
            className="size-6 accent-brasa"
            checked={canal.encendido}
            onChange={(e) => alCambiar({ encendido: e.target.checked })}
          />
        </span>
      </label>
      <div className="flex min-h-11 items-center gap-3">
        <label htmlFor={id} className="sr-only">
          {volumenDe}
        </label>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          className="h-11 min-w-0 flex-1 accent-brasa disabled:opacity-40"
          value={porcentaje}
          aria-valuetext={`${porcentaje} %`}
          disabled={!canal.encendido}
          onChange={(e) => alCambiar({ volumen: Number(e.target.value) / 100 })}
        />
        <span aria-hidden="true" className="w-14 text-right text-base text-niebla">
          {porcentaje} %
        </span>
      </div>
    </div>
  );
}

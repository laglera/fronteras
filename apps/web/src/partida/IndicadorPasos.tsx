import { NOMBRE_PASO, PASOS, type Paso } from './pasos';

interface Props {
  paso: Paso;
  bloqueado: boolean;
  alVolver: (paso: Paso) => void;
}

/** Los tres pasos del turno. Se puede volver a los ya dados; se avanza con el botón principal. */
export function IndicadorPasos({ paso, bloqueado, alVolver }: Props) {
  const actual = PASOS.indexOf(paso);
  return (
    <ol aria-label="Pasos del turno" className="flex items-center gap-1 estrecha:gap-0">
      {PASOS.map((p, i) => {
        const contenido = (
          <>
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-[15px] estrecha:size-5.5 leading-none ${i === actual ? 'bg-noche text-white' : i < actual ? 'bg-niebla text-noche' : 'bg-noche-3'}`}
            >
              {i + 1}
            </span>
            {NOMBRE_PASO[p]}
          </>
        );
        const clase =
          'flex min-h-9 items-center gap-1.5 rounded-full pr-3 pl-1.5 text-[17px] font-bold estrecha:min-h-11 estrecha:gap-1 estrecha:pr-2 estrecha:pl-1 estrecha:text-[15px]';
        return (
          <li key={p}>
            {i < actual ? (
              <button
                type="button"
                aria-label={`Volver al paso ${i + 1}, ${NOMBRE_PASO[p]}`}
                aria-disabled={bloqueado || undefined}
                className={`${clase} text-niebla hover:bg-noche-3`}
                onClick={() => !bloqueado && alVolver(p)}
              >
                {contenido}
              </button>
            ) : (
              <span
                aria-current={i === actual ? 'step' : undefined}
                className={`${clase} ${i === actual ? 'bg-white text-noche' : 'text-humo'}`}
              >
                {contenido}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

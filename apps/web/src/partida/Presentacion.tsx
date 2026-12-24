import type { VistaPartida } from '@fronteras/shared';
import { useEffect, useState } from 'react';
import { colorDe, jugadorDe, nombreColor, Simbolo, sobreColorDe } from '../jugadores';
import type { EntradaCronica } from '../red/tipos';

/** Lo que dura si no se toca nada. */
const PRESENTACION_MS = 3_000;

/** Al empezar la partida, una vez, se enseña con qué color se juega. No al volver a entrar en ella. */
export function usePresentacion(cronica: readonly EntradaCronica[], vista: VistaPartida): boolean {
  const [presentando, setPresentando] = useState(
    () => vista.ronda === 1 && cronica.some(({ evento }) => evento.tipo === 'partidaIniciada'),
  );
  useEffect(() => {
    if (!presentando) return;
    const quitar = () => setPresentando(false);
    const espera = setTimeout(quitar, PRESENTACION_MS);
    window.addEventListener('pointerdown', quitar);
    window.addEventListener('keydown', quitar);
    return () => {
      clearTimeout(espera);
      window.removeEventListener('pointerdown', quitar);
      window.removeEventListener('keydown', quitar);
    };
  }, [presentando]);
  return presentando;
}

export function Presentacion({ vista }: { vista: VistaPartida }) {
  const yo = jugadorDe(vista, vista.yo);
  if (!yo) return null;
  return (
    <p
      className="surgir flex items-center justify-center gap-3 rounded-[8px] px-5 py-3 text-xl leading-tight outline-3 outline-white estrecha:px-4 estrecha:text-lg"
      style={{ background: colorDe(yo.asiento), color: sobreColorDe(yo.asiento) }}
    >
      <Simbolo asiento={yo.asiento} tamano={26} plano />
      <span>
        <b>Juegas con el {nombreColor(yo.asiento)}.</b> Estos son tus territorios.
      </span>
    </p>
  );
}

import { TERRITORIO_IDS, tropasQueDa, type VistaPartida } from '@fronteras/shared';
import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { colorDe, jugadorDe, sobreColorDe } from '../jugadores';
import { etiquetaDe, type Nivel } from './datos';

/** Al empezar el turno propio, lo que da cada territorio sale de él y va al contador. */
export function Recogida({ vista, nivel }: { vista: VistaPartida; nivel: Nivel }) {
  const capa = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const contador = document.querySelector('[data-contador]')?.getBoundingClientRect();
    if (!contador) return;
    for (const e of capa.current?.querySelectorAll<HTMLElement>('b') ?? []) {
      const { x, y, width, height } = e.getBoundingClientRect();
      e.style.setProperty('--dx', `${contador.x + contador.width / 2 - x - width / 2}px`);
      e.style.setProperty('--dy', `${contador.y + contador.height / 2 - y - height / 2}px`);
    }
  }, []);
  const yo = jugadorDe(vista, vista.yo);
  if (!yo) return null;
  const color = { background: colorDe(yo.asiento), color: sobreColorDe(yo.asiento) };
  return (
    <div ref={capa} className="recogida" aria-hidden="true">
      {TERRITORIO_IDS.filter((id) => vista.territorios[id].dueno === vista.yo).map((id) => {
        const [x, y] = etiquetaDe(id, nivel);
        return (
          <span key={id} style={{ '--px': x, '--py': y } as CSSProperties}>
            <b style={color}>+{tropasQueDa(id)}</b>
          </span>
        );
      })}
    </div>
  );
}

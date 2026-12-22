import { MAPA, type InformeCombate } from '@fronteras/shared';
import { useEffect, useRef } from 'react';
import { plural, tropas } from '../textos';
import { Fila, Mensaje } from './Piezas';

/** «Seguir» sale donde estaba «Atacar»: hasta pasado este tiempo es el final de un doble clic. */
const MARGEN_DOBLE_CLIC_MS = 500;

/** Resultado de mi último ataque. */
export function Informe({ informe: i, alCerrar }: { informe: InformeCombate; alCerrar: () => void }) {
  const abierto = useRef(0);
  useEffect(() => {
    abierto.current = Date.now();
  }, []);
  const lugar = MAPA[i.destino].nombre;
  const titulo = {
    conquista: `Has ocupado ${lugar}`,
    victoriaSinOcupacion: `Ganas, pero no ocupas ${lugar}`,
    derrota: `Tu ataque a ${lugar} fracasa`,
  }[i.resultado];
  const texto = {
    conquista: `Has perdido ${tropas(i.bajasAtacante)}. ${plural(i.supervivientes, 'se queda', 'se quedan')} allí, sin poder actuar hasta tu próximo turno.`,
    victoriaSinOcupacion: `${plural(i.supervivientes, 'tropa ha sobrevivido y ha vuelto agotada', 'tropas han sobrevivido y han vuelto agotadas')}. Hacían falta ${i.guarnicionNecesaria} para controlar a su población.`,
    derrota: `Tu fuerza era ${i.ataque.toLocaleString('es')} y la suya, ${i.defensa.toLocaleString('es')}. Has perdido ${tropas(i.bajasAtacante)} y el defensor, ${i.bajasDefensor}.`,
  }[i.resultado];
  return (
    <Fila>
      <Mensaje titulo={titulo}>{texto}</Mensaje>
      <button
        type="button"
        className="boton h-16 min-w-34 text-xl estrecha:h-12"
        onClick={() => Date.now() - abierto.current > MARGEN_DOBLE_CLIC_MS && alCerrar()}
      >
        Seguir
      </button>
    </Fila>
  );
}

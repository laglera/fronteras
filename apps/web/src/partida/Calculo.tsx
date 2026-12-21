import {
  BALANCE,
  MAPA,
  type TerritorioId,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { ReactNode } from 'react';
import { entre, NOMBRE_TERRENO, tropas } from '../textos';

interface Props {
  vista: VistaPartida;
  destino: TerritorioId;
  previa: VistaPreviaCombate;
}

const decimal = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 1 });

/** De dónde salen los porcentajes del ataque que se está preparando. */
export function Calculo({ vista, destino, previa: p }: Props) {
  const { nombre, terreno } = MAPA[destino];
  const conDueno = vista.territorios[destino].dueno !== null;
  return (
    <div className="grid gap-5">
      <dl className="grid gap-3">
        <Linea nombre={`Tu ataque con ${tropas(p.enviadas)}`} valor={`${decimal(p.ataque.min)} a ${decimal(p.ataque.max)}`}>
          {p.conSuministro ? 'Con suministro.' : `Sin suministro, vale un ${BALANCE.combate.multiplicadorSinSuministro * 100} %.`}
        </Linea>
        <Linea nombre="Su defensa" valor={`${decimal(p.defensa.min)} a ${decimal(p.defensa.max)}`}>
          {tropas(p.tropasDefensoras)}, {p.milicia} de milicia y {p.apoyoAliado} de apoyo aliado.{' '}
          {NOMBRE_TERRENO[terreno]} ×{p.defensaTerreno.toLocaleString('es')}, fortificación ×
          {p.defensaFortificacion.toLocaleString('es')}.
        </Linea>
        <Linea nombre="Te quedan si ganas" valor={p.supervivientes ? entre(p.supervivientes) : '0'} />
        <Linea nombre="Guarnición que exige" valor={p.guarnicionNecesaria} />
        <Linea nombre="Para ocupar seguro" valor={tropas(p.tropasParaOcupacionSegura)} />
      </dl>
      <div className="grid gap-2 text-niebla">
        <p>
          <b className="text-white">Si ganas sin ocupar,</b> {nombre} se queda sin tropas y pierde{' '}
          {BALANCE.combate.lealtadPerdidaSinOcupacion} de lealtad, pero sigue siendo{' '}
          {conDueno ? 'de su dueño' : 'neutral'}. Tus supervivientes vuelven agotados.
        </p>
        <p>
          <b className="text-white">Si pierdes,</b> caen {Math.round(BALANCE.combate.bajasAtacanteDerrota * 100)} de
          cada 100 tropas que envías.
        </p>
        <p>La suerte cambia cada fuerza hasta un {Math.round((BALANCE.combate.azarMax - 1) * 100)} % arriba o abajo.</p>
      </div>
    </div>
  );
}

function Linea(p: { nombre: string; valor: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-noche-3 pb-3">
      <div className="flex items-baseline justify-between gap-4">
        <dt>{p.nombre}</dt>
        <dd className="text-right text-lg font-bold">{p.valor}</dd>
      </div>
      {p.children && <dd className="text-[15px] text-niebla">{p.children}</dd>}
    </div>
  );
}

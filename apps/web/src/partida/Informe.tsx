import { MAPA, type InformeCombate } from '@fronteras/shared';
import { plural, tropas } from '../textos';

/** Resultado de mi último ataque. */
export function Informe({ informe: i, alCerrar }: { informe: InformeCombate; alCerrar: () => void }) {
  const lugar = MAPA[i.destino].nombre;
  const titulo = {
    conquista: `${lugar} es tuyo`,
    victoriaSinOcupacion: 'Victoria sin ocupación',
    derrota: `${lugar} resiste`,
  }[i.resultado];
  const texto = {
    conquista: `Has perdido ${tropas(i.bajasAtacante)} y lo ocupan ${i.supervivientes}, agotadas hasta tu próximo turno.`,
    victoriaSinOcupacion: `Has derrotado a sus defensores, pero solo ${plural(i.supervivientes, 'ha sobrevivido', 'han sobrevivido')} y hacían falta ${i.guarnicionNecesaria} para controlar a su población. Tus tropas han vuelto agotadas.`,
    derrota: `Tu ataque valía ${i.ataque.toLocaleString('es')} y su defensa, ${i.defensa.toLocaleString('es')}. Has perdido ${tropas(i.bajasAtacante)} y el defensor, ${i.bajasDefensor}.`,
  }[i.resultado];
  return (
    <div role="status" className="surgir mb-3 flex gap-3 border-2 border-tinta bg-papel-2 p-2.5">
      <div className="flex-1">
        <p className="text-lg leading-tight font-black">{titulo}</p>
        <p className="leading-snug">{texto}</p>
      </div>
      <button type="button" className="boton self-start px-3" onClick={alCerrar}>
        Vale
      </button>
    </div>
  );
}

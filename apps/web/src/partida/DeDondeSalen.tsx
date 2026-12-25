import { MAPA, type VistaPartida } from '@fronteras/shared';
import { jugadorDe } from '../jugadores';
import { enumerar, sinAtaques, tropas } from '../textos';
import { desglose, salidaDe } from './ganancia';

/** De dónde salen las tropas que se ganan por turno. Suma a la vista. */
export function DeDondeSalen({ vista }: { vista: VistaPartida }) {
  const yo = jugadorDe(vista, vista.yo);
  if (!yo) return null;
  const partes = desglose(vista, yo.id);
  const { total, motivos } = salidaDe(yo);
  return (
    <div className="grid gap-4 text-lg leading-snug">
      <table className="w-full">
        <caption className="sr-only">Lo que ganas por turno</caption>
        <tbody>
          {partes.map((p) => (
            <tr key={p.clave} className="border-t border-noche-3 align-baseline first:border-0">
              <th scope="row" className="py-2 text-left font-normal">
                <b>{p.nombre}</b>
                {p.cadaUno ? ` a +${p.cadaUno}` : ' entera'}
                {p.territorios && (
                  <span className="block text-[15px] leading-5 text-niebla">
                    {enumerar(p.territorios.map((id) => MAPA[id].nombre))}
                  </span>
                )}
              </th>
              <td className="pl-3 text-right text-xl font-bold">+{p.tropas}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-white align-baseline">
            <th scope="row" className="py-2 text-left text-xl">
              Ganas por turno
            </th>
            <td className="pl-3 text-right text-3xl font-bold">+{yo.tropasPorTurno}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-niebla">
        Las recibes al empezar tu turno. Si conquistas un territorio, sumas lo que da; si lo pierdes,
        lo restas.
      </p>
      {sinAtaques(vista) && total > 0 && (
        <p className="text-niebla">
          <b className="text-white">Solo en tu primer turno, {tropas(total)} más:</b>{' '}
          {enumerar(motivos.map((m) => `${m.tropas} ${m.motivo}`))}.
        </p>
      )}
    </div>
  );
}

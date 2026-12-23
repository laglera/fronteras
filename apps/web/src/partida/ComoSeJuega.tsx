import { BALANCE } from '@fronteras/shared';
import { IconoFronteraCerrada, IconoPoblacion, IconoRuta } from './Iconos';

const { territoriosParaGanar, rondas } = BALANCE.partida;
const { poblacionPorTropa } = BALANCE.turno;

const SIMBOLOS = [
  { nombre: 'Población', icono: <IconoPoblacion /> },
  { nombre: 'Ruta por mar', icono: <IconoRuta /> },
  { nombre: 'Frontera cerrada', icono: <IconoFronteraCerrada /> },
];

/** Las reglas enteras. */
export function ComoSeJuega({ alRepetir }: { alRepetir: () => void }) {
  return (
    <div className="grid gap-4 text-lg leading-snug">
      <ol className="grid list-decimal gap-3 pl-6 marker:font-bold marker:text-ocaso">
        <li>
          Ganas con <b>{territoriosParaGanar} territorios</b>, o si tienes más que nadie al acabar la
          ronda {rondas}. Si hay empate, deciden las tropas.
        </li>
        <li>
          En cada turno recibes <b>1 tropa por cada {poblacionPorTropa} de población</b> que tengas y
          las colocas donde quieras.
        </li>
        <li>
          Conquistar un territorio <b>cuesta sus tropas más su población</b>. Brillan los que puedes
          conquistar ahora, con su precio.
        </li>
        <li>
          En cada territorio tuyo se quedan siempre <b>tantas tropas como población</b>, y las que
          atacan o se mueven descansan hasta tu próximo turno.
        </li>
      </ol>
      <ul aria-label="En el mapa" className="flex flex-wrap gap-x-4 gap-y-1 text-base text-niebla">
        {SIMBOLOS.map(({ nombre, icono }) => (
          <li key={nombre} className="flex items-center gap-1.5">
            {icono}
            {nombre}
          </li>
        ))}
      </ul>
      <button type="button" className="boton boton-acero w-full" onClick={alRepetir}>
        Repetir el aviso del primer turno
      </button>
    </div>
  );
}

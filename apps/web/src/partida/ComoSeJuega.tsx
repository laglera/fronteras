import { BALANCE, CONTINENTES, CONTINENTE_IDS } from '@fronteras/shared';
import { enumerar } from '../textos';
import { IconoFronteraCerrada, IconoRuta } from './Iconos';

const { territoriosParaGanar, rondas } = BALANCE.partida;
const { terrenoPorTropa } = BALANCE.turno;

const BONUS = enumerar(
  CONTINENTE_IDS.map((id) => `${CONTINENTES[id].nombre} +${BALANCE.continentes[id]}`),
);

const SIMBOLOS = [
  { nombre: 'Ruta por mar', icono: <IconoRuta /> },
  { nombre: 'Frontera cerrada: no se pasa', icono: <IconoFronteraCerrada /> },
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
          En cada turno recibes <b>tropas nuevas</b> por tu terreno: un territorio grande vale 3
          puntos, uno mediano 2 y uno pequeño 1, y cada {terrenoPorTropa} puntos dan 1 tropa. Un
          continente entero da más: {BONUS}.
        </li>
        <li>
          Toca un territorio tuyo para reforzarlo, mover sus tropas o atacar. Conquistar{' '}
          <b>cuesta las tropas que haya allí más 1</b>, y brillan los que puedes conquistar ahora.
        </li>
        <li>
          En cada territorio tuyo se queda siempre <b>al menos 1 tropa</b>, y las que atacan o se
          mueven descansan hasta tu próximo turno.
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

import { BALANCE, CONTINENTES, CONTINENTE_IDS } from '@fronteras/shared';
import { enumerar } from '../textos';
import { IconoRuta } from './Iconos';

const { territoriosParaGanar, rondas } = BALANCE.partida;
const { terrenoPorTropa } = BALANCE.turno;

const BONUS = enumerar(
  CONTINENTE_IDS.map((id) => `${CONTINENTES[id].nombre} +${BALANCE.continentes[id]}`),
);

/** Las reglas enteras. */
export function ComoSeJuega(props: { alRepetir: () => void; alVerCreditos: () => void }) {
  const { alRepetir, alVerCreditos } = props;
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
          continente entero da más: {BONUS}. En el primer turno llegan algunas de más, para igualar
          las salidas.
        </li>
        <li>
          Los tuyos llevan un <b>borde blanco</b>; los que puedes conquistar ahora brillan y lo llevan{' '}
          <b>a rayas</b>; los que no tienen color no son de nadie.
        </li>
        <li>
          Toca un territorio tuyo para reforzarlo, mover sus tropas o atacar. Conquistar{' '}
          <b>cuesta las tropas que haya allí más 1</b>.
        </li>
        <li>
          <b>Si dos territorios se tocan, se puede pasar</b> de uno a otro. Si no, solo por una ruta
          de puntos en el mar{' '}
          <span className="inline-block align-middle">
            <IconoRuta />
          </span>
          . Las fronteras amarillas separan los continentes.
        </li>
        <li>
          En cada territorio tuyo se queda siempre <b>al menos 1 tropa</b>, y las que atacan o se
          mueven descansan hasta tu próximo turno.
        </li>
        <li>
          Puedes <b>aliarte</b> con otro jugador: mientras dura, no podéis atacaros. Aun así, solo gana
          uno.
        </li>
      </ol>
      <button type="button" className="boton boton-acero w-full" onClick={alRepetir}>
        Repetir el aviso del primer turno
      </button>
      <button type="button" className="boton w-full" onClick={alVerCreditos}>
        Créditos
      </button>
    </div>
  );
}

import {
  BALANCE,
  CONTINENTES,
  CONTINENTE_IDS,
  segunJugadores,
  territoriosParaGanar,
} from '@fronteras/shared';
import { enumerar, GUARNICION, SIN_ATAQUES } from '../textos';
import { IconoRuta } from './Iconos';

const { rondas, guarnicion, territoriosParaGanar: META } = BALANCE.partida;
const { grande, pequeno } = BALANCE.turno.tropasPorTamano;

const BONUS = enumerar(
  CONTINENTE_IDS.map((id) => `${CONTINENTES[id].nombre} +${BALANCE.continentes[id]}`),
);

interface Props {
  /** Cuántos juegan, si se lee desde una partida. */
  jugadores?: number;
  alRepetir: () => void;
  alVerCreditos: () => void;
}

/** Las reglas enteras. */
export function ComoSeJuega({ jugadores, alRepetir, alVerCreditos }: Props) {
  return (
    <div className="grid gap-4 text-lg leading-snug">
      <ol className="grid list-decimal gap-3 pl-6 marker:font-bold marker:text-ocaso">
        <li>
          Ganas con <b>{jugadores ? territoriosParaGanar(jugadores) : META[4]} territorios</b>
          {!jugadores && ` (${META[2]} si jugáis dos)`}, o si tienes más que nadie al acabar la ronda{' '}
          {rondas}. Si hay empate, deciden las tropas.
        </li>
        <li>
          <b>Todo el mapa está repartido</b>, y cada partida empieza con otro reparto. {SIN_ATAQUES}{' '}
          Prepara tus fronteras.
        </li>
        <li>
          Al empezar tu turno recibes tropas: cada territorio grande da <b>+{grande} por turno</b> y
          cada pequeño, <b>+{pequeno}</b>. Un continente entero da más: {BONUS}.
        </li>
        <li>
          Los tuyos llevan un <b>borde blanco</b>; los que puedes conquistar ahora brillan y lo llevan{' '}
          <b>a rayas</b>.
        </li>
        <li>
          Toca un territorio tuyo para reforzarlo, mover sus tropas o atacar. Conquistar{' '}
          <b>cuesta las tropas que haya allí más {guarnicion}</b>, que se quedan en él. La cuenta te la
          da hecha el juego.
        </li>
        <li>
          <b>{GUARNICION}</b> Las que atacan o se mueven descansan hasta tu próximo turno.
        </li>
        <li>
          <b>Si dos territorios se tocan, se puede pasar</b> de uno a otro. Si no, solo por una ruta
          de puntos en el mar{' '}
          <span className="inline-block align-middle">
            <IconoRuta />
          </span>
          . Dos salen por un borde del mapa y entran por el otro: unen Alaska con Lejano Oriente y
          Australia con Argentina. Las fronteras amarillas separan los continentes.
        </li>
        {segunJugadores(jugadores ?? 4) === 4 && (
          <li>
            Puedes <b>aliarte</b> con otro jugador: mientras dura, no podéis atacaros. Aun así, solo
            gana uno.
          </li>
        )}
        <li>
          Jugar más tarde y algunas zonas son una desventaja. Para igualarla, hay quien recibe{' '}
          <b>tropas de más en su primer turno</b>: el marcador dice cuántas y por qué.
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

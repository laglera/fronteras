import type {
  JugadorId,
  JugadorVista,
  OperacionDiplomatica,
  Pacto,
  TipoPacto,
  VistaPartida,
} from '@fronteras/shared';
import { azarDeTexto } from './azar';
import { misTerritorios, situacion, vecinosAjenos } from './bot';
import { comprobarDiplomacia } from './diplomacia';

/** No pacta con quien le saque más de esta ventaja en puntos: solo le ayudaría a ganar. */
const VENTAJA_MAXIMA = 1.25;
/** Con qué frecuencia busca un pacto al empezar su turno. */
const PROBABILIDAD_PROPONER = 0.25;

/*
 * Tampoco aquí guarda memoria el bot. Primero responde a todo lo que ha recibido. Después, y solo
 * en su turno, puede enviar una propuesta: mientras esté pendiente no envía otra, y no propone nada
 * que un bot fuera a rechazar, así que dos bots no pueden repetir la misma negociación sin fin.
 *
 * Nunca cancela ni traiciona: el castigo le costaría más que esperar a que venza el pacto.
 */
export function elegirDiplomaciaBot(vista: VistaPartida): OperacionDiplomatica | null {
  const operacion = responder(vista) ?? proponer(vista);
  return operacion && comprobarDiplomacia(vista, operacion) === null ? operacion : null;
}

const buscar = (vista: VistaPartida, id: JugadorId) => vista.jugadores.find((j) => j.id === id);

/** Regla única del bot para querer un pacto. Sirve también para prever qué responderá otro. */
function leInteresa(jugador: JugadorVista, socio: JugadorVista): boolean {
  return socio.puntos <= jugador.puntos * VENTAJA_MAXIMA;
}

function responder(vista: VistaPartida): OperacionDiplomatica | null {
  const recibida = vista.propuestas.find((p) => p.para === vista.yo);
  if (!recibida) return null;
  const yo = buscar(vista, vista.yo);
  const otro = buscar(vista, recibida.de);
  const aceptacion = { tipo: 'responder', propuestaId: recibida.id, aceptar: true } as const;
  const aceptar =
    yo !== undefined &&
    otro !== undefined &&
    leInteresa(yo, otro) &&
    comprobarDiplomacia(vista, aceptacion) === null;
  return { ...aceptacion, aceptar };
}

/** Busca un pacto con el vecino que más tropas tiene pegadas a su frontera. */
function proponer(vista: VistaPartida): OperacionDiplomatica | null {
  const yo = buscar(vista, vista.yo);
  if (!yo || vista.turno.jugadorId !== vista.yo) return null;
  if (vista.propuestas.some((p) => p.de === vista.yo)) return null;

  const azar = azarDeTexto(`${situacion(vista)}|pacto`);
  if (azar >= PROBABILIDAD_PROPONER) return null;
  const pacto: TipoPacto = azar < PROBABILIDAD_PROPONER / 2 ? 'alianza' : 'noAgresion';

  const frontera = new Set(misTerritorios(vista).flatMap(({ id }) => vecinosAjenos(vista, id)));
  const duenos = [...frontera].map((id) => vista.territorios[id].dueno);
  const socios = vista.pactos.filter((p) => p.jugadores.includes(vista.yo)).flatMap(otraParte(yo));
  const amenaza = (rival: JugadorVista) =>
    [...frontera]
      .map((id) => vista.territorios[id])
      .filter((t) => t.dueno === rival.id)
      // La fracción solo decide los empates, para que no favorezcan siempre al mismo asiento.
      .reduce((suma, t) => suma + t.tropas, azarDeTexto(`${situacion(vista)}|${rival.id}`));

  const elegido = vista.jugadores
    .filter(
      (rival) =>
        duenos.includes(rival.id) &&
        !socios.includes(rival.id) &&
        // Tras el pacto debe quedarle alguien, aunque sea neutral, a quien atacar.
        duenos.some((d) => d !== rival.id && (d === null || !socios.includes(d))) &&
        leInteresa(yo, rival) &&
        leInteresa(rival, yo) &&
        comprobarDiplomacia(vista, { tipo: 'proponer', para: rival.id, pacto }) === null,
    )
    .sort((a, b) => amenaza(b) - amenaza(a))[0];
  return elegido ? { tipo: 'proponer', para: elegido.id, pacto } : null;
}

const otraParte =
  (yo: JugadorVista) =>
  (pacto: Pacto): JugadorId[] =>
    pacto.jugadores.filter((id) => id !== yo.id);

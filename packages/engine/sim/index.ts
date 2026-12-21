import { parseArgs } from 'node:util';
import {
  BALANCE,
  MAPA,
  TERRITORIO_IDS,
  esquemaAccion,
  esquemaEstado,
  esquemaVista,
  estaEnJuego,
  type EstadoPartida,
  type JugadorId,
  type ParticipanteInicial,
} from '@fronteras/shared';
import { motor } from '../src/index';

/** Muy por encima de lo que cabe en un turno: solo se alcanza si el bot entra en un bucle. */
const MAXIMO_ACCIONES_POR_TURNO = 500;

function comprobar(condicion: boolean, mensaje: string): asserts condicion {
  if (!condicion) throw new Error(mensaje);
}

function comprobarEstado(estado: EstadoPartida): void {
  for (const id of TERRITORIO_IDS) {
    const t = estado.territorios[id];
    for (const [campo, valor] of Object.entries(t)) {
      if (typeof valor !== 'number') continue;
      comprobar(Number.isInteger(valor) && valor >= 0, `${id}: ${campo} vale ${valor}`);
    }
    comprobar(t.agotadas <= t.tropas, `${id}: más agotadas (${t.agotadas}) que tropas`);
    comprobar(
      t.poblacion >= 1 && t.poblacion <= MAPA[id].poblacionMaxima,
      `${id}: población ${t.poblacion}`,
    );
    comprobar(
      t.dueno === null || estaEnJuego(estado.jugadores.length, id),
      `${id}: está fuera de juego y tiene dueño`,
    );
    comprobar(t.lealtad <= BALANCE.lealtad.maxima, `${id}: lealtad ${t.lealtad}`);
    comprobar(
      t.fortificacion <= BALANCE.fortificar.nivelMaximo,
      `${id}: fortificación ${t.fortificacion}`,
    );
  }
  for (const j of estado.jugadores) {
    comprobar(Number.isInteger(j.oro) && j.oro >= 0, `${j.id}: oro ${j.oro}`);
    comprobar(Number.isInteger(j.comida) && j.comida >= 0, `${j.id}: comida ${j.comida}`);
    const propios = TERRITORIO_IDS.filter((id) => estado.territorios[id].dueno === j.id).length;
    comprobar(j.eliminado === (propios === 0), `${j.id}: eliminado no cuadra con el mapa`);
    comprobar(
      j.capital === null || estado.territorios[j.capital].dueno === j.id,
      `${j.id}: su capital es de otro`,
    );
  }
  comprobar(estado.ronda <= BALANCE.partida.rondas, `ronda ${estado.ronda}`);
  comprobar((estado.fase === 'terminada') === (estado.resultado !== null), 'resultado y fase');
  if (estado.fase === 'enCurso') {
    const activo = estado.jugadores.find((j) => j.id === estado.turno.jugadorId);
    comprobar(activo !== undefined && !activo.eliminado, 'turno de un jugador eliminado');
  }
}

function jugar(semilla: number, numJugadores: number): EstadoPartida {
  const participantes = Array.from({ length: numJugadores }, (_, i): ParticipanteInicial => {
    const id: JugadorId = `j${i + 1}`;
    return { id, apodo: `Bot ${i + 1}`, esBot: true };
  });
  let { estado } = motor.crearPartida({ semilla, participantes });
  let turno = 0;
  let accionesDelTurno = 0;
  comprobarEstado(estado);

  while (estado.fase === 'enCurso') {
    const { jugadorId, numero } = estado.turno;
    const vista = motor.vistaPara(estado, jugadorId);
    if (numero !== turno) {
      comprobar(numero > turno, 'el número de turno no avanza');
      turno = numero;
      accionesDelTurno = 0;
      // Validar los esquemas completos es caro: basta con una vez por turno.
      esquemaEstado.parse(estado);
      esquemaVista.parse(vista);
    }
    comprobar(++accionesDelTurno <= MAXIMO_ACCIONES_POR_TURNO, 'el turno no termina nunca');

    const accion = esquemaAccion.parse(motor.elegirAccionBot(vista));
    const resultado = motor.aplicarAccion(estado, jugadorId, accion);
    if (!resultado.ok) {
      throw new Error(`acción rechazada ${JSON.stringify(accion)}: ${resultado.error.mensaje}`);
    }
    estado = resultado.estado;
    comprobarEstado(estado);
  }
  return estado;
}

const porcentaje = (parte: number, total: number) => `${((100 * parte) / total).toFixed(1)} %`;

function simular(numJugadores: number, partidas: number): void {
  const victorias = Array.from({ length: numJugadores }, () => 0);
  const motivos = new Map<string, number>();
  let empates = 0;
  let rondas = 0;

  for (let semilla = 1; semilla <= partidas; semilla++) {
    let final: EstadoPartida;
    try {
      final = jugar(semilla, numJugadores);
    } catch (causa) {
      throw new Error(`Fallo con ${numJugadores} jugadores y semilla ${semilla}`, { cause: causa });
    }
    const { resultado } = final;
    const ganador = final.jugadores.find((j) => j.id === resultado?.ganador);
    if (ganador) victorias[ganador.asiento] = (victorias[ganador.asiento] ?? 0) + 1;
    else empates++;
    if (resultado) motivos.set(resultado.motivo, (motivos.get(resultado.motivo) ?? 0) + 1);
    rondas += final.ronda;
  }

  console.log(`\n${numJugadores} jugadores · ${partidas} partidas`);
  victorias.forEach((v, asiento) =>
    console.log(`  Asiento ${asiento + 1}: ${porcentaje(v, partidas)}`),
  );
  console.log(`  Empates: ${porcentaje(empates, partidas)}`);
  console.log(`  Duración media: ${(rondas / partidas).toFixed(1)} rondas`);
  const detalle = [...motivos].map(([motivo, n]) => `${motivo} ${porcentaje(n, partidas)}`);
  console.log(`  Final: ${detalle.join(', ')}`);
}

function leerPartidas(): number {
  const { values } = parseArgs({
    options: { partidas: { type: 'string', default: '1000' } },
  });
  const partidas = Number(values.partidas);
  if (!Number.isInteger(partidas) || partidas < 1) {
    throw new Error('--partidas debe ser un número entero mayor que 0.');
  }
  return partidas;
}

try {
  const partidas = leerPartidas();
  for (const numJugadores of [2, 3, 4]) simular(numJugadores, partidas);
  console.log('\nTodas las partidas han terminado sin errores.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

import { parseArgs } from 'node:util';
import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  esquemaAccion,
  esquemaEstado,
  esquemaVista,
  type Cuadrante,
  type EstadoPartida,
  type JugadorId,
  type ParticipanteInicial,
} from '@fronteras/shared';
import { motor } from '../src/index';
import { crearPartidaEn } from '../src/partida';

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

function jugar(semilla: number, cuadrantes: readonly Cuadrante[]): EstadoPartida {
  const participantes = Array.from({ length: cuadrantes.length }, (_, i): ParticipanteInicial => {
    const id: JugadorId = `j${i + 1}`;
    return { id, apodo: `Bot ${i + 1}`, esBot: true };
  });
  let { estado } = crearPartidaEn(cuadrantes, { semilla, participantes });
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

const porcentaje = (parte: number, total: number) =>
  total === 0 ? '–' : `${((100 * parte) / total).toFixed(1)} %`;

/**
 * Con 2 jugadores cada semilla se juega dos veces, la segunda con los cuadrantes intercambiados: si
 * no, el primero en jugar siempre estaría en el mismo sitio. Con 4 se usa siempre el reparto real.
 */
function prepararPartida(numero: number, numJugadores: 2 | 4) {
  const cuadrantes: readonly Cuadrante[] = CUADRANTES_POR_JUGADORES[numJugadores];
  if (numJugadores === 4) return { semilla: numero, cuadrantes };
  return {
    semilla: Math.ceil(numero / 2),
    cuadrantes: numero % 2 === 0 ? cuadrantes.toReversed() : cuadrantes,
  };
}

function simular(numJugadores: 2 | 4, partidas: number): void {
  const reparto = CUADRANTES_POR_JUGADORES[numJugadores];
  const asientos = [...reparto.keys()];
  /** Partidas jugadas y ganadas con cada asiento en cada cuadrante. */
  const casillas = asientos.flatMap((asiento) =>
    reparto.map((cuadrante) => ({ asiento, cuadrante, jugadas: 0, ganadas: 0 })),
  );
  const motivos = new Map<string, number>();
  let empates = 0;
  let rondas = 0;

  for (let numero = 1; numero <= partidas; numero++) {
    const { semilla, cuadrantes } = prepararPartida(numero, numJugadores);
    let final: EstadoPartida;
    try {
      final = jugar(semilla, cuadrantes);
    } catch (causa) {
      throw new Error(`Fallo con semilla ${semilla} y cuadrantes ${cuadrantes.join()}`, {
        cause: causa,
      });
    }
    const { resultado } = final;
    const ganador = final.jugadores.find((j) => j.id === resultado?.ganador);
    if (!ganador) empates++;
    for (const casilla of casillas) {
      if (cuadrantes[casilla.asiento] !== casilla.cuadrante) continue;
      casilla.jugadas++;
      if (ganador?.asiento === casilla.asiento) casilla.ganadas++;
    }
    if (resultado) motivos.set(resultado.motivo, (motivos.get(resultado.motivo) ?? 0) + 1);
    rondas += final.ronda;
  }

  const victorias = (grupo: typeof casillas) =>
    porcentaje(
      grupo.reduce((suma, c) => suma + c.ganadas, 0),
      grupo.reduce((suma, c) => suma + c.jugadas, 0),
    ).padStart(8);

  console.log(`\n${numJugadores} jugadores · ${partidas} partidas · victorias`);
  console.log(`  ${''.padEnd(10)}${reparto.map((c) => c.padStart(8)).join('')}${'total'.padStart(8)}`);
  for (const asiento of asientos) {
    const fila = casillas.filter((c) => c.asiento === asiento);
    const celdas = fila.map((c) => victorias([c])).join('');
    console.log(`  Asiento ${asiento + 1} ${celdas}${victorias(fila)}`);
  }
  const totales = reparto.map((c) => victorias(casillas.filter((x) => x.cuadrante === c)));
  console.log(`  Cuadrante ${totales.join('')}`);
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
  for (const numJugadores of [2, 4] as const) simular(numJugadores, partidas);
  console.log('\nTodas las partidas han terminado sin errores.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

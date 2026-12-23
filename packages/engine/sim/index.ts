import { parseArgs } from 'node:util';
import {
  BALANCE,
  CUADRANTES_POR_JUGADORES,
  MAPA,
  TERRITORIO_IDS,
  esquemaAccion,
  esquemaEstado,
  esquemaOperacion,
  esquemaVista,
  type Accion,
  type Cuadrante,
  type EstadoPartida,
  type JugadorId,
  type ParticipanteInicial,
} from '@fronteras/shared';
import { motor } from '../src/index';
import { crearPartidaEn } from '../src/partida';

/** Muy por encima de lo que cabe en un turno: solo se alcanza si el bot entra en un bucle. */
const MAXIMO_ACCIONES_POR_TURNO = 500;
/** Lo mismo para las operaciones de todos los bots en una negociación. */
const MAXIMO_OPERACIONES = 50;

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
    comprobar(t.tropas >= MAPA[id].poblacion, `${id}: ${t.tropas} tropas no cubren su población`);
  }
  for (const j of estado.jugadores) {
    comprobar(Number.isInteger(j.porColocar) && j.porColocar >= 0, `${j.id}: ${j.porColocar} por colocar`);
    const propios = TERRITORIO_IDS.filter((id) => estado.territorios[id].dueno === j.id).length;
    comprobar(j.eliminado === (propios === 0), `${j.id}: eliminado no cuadra con el mapa`);
  }
  comprobar(estado.ronda <= BALANCE.partida.rondas, `ronda ${estado.ronda}`);
  comprobar((estado.fase === 'terminada') === (estado.resultado !== null), 'resultado y fase');
  if (estado.fase === 'enCurso') {
    const activo = estado.jugadores.find((j) => j.id === estado.turno.jugadorId);
    comprobar(activo !== undefined && !activo.eliminado, 'turno de un jugador eliminado');
  }
}

function comprobarPactos(estado: EstadoPartida): void {
  const { pactos, propuestas, jugadores, ronda } = estado;
  const activos = jugadores.filter((j) => !j.eliminado).map((j) => j.id);
  if (activos.length <= BALANCE.pactos.activosSinPactos) {
    comprobar(pactos.length + propuestas.length === 0, 'pactos sin jugadores suficientes');
  }
  for (const pacto of pactos) {
    comprobar(pacto.hastaRonda >= ronda, `${pacto.id}: ya debería haber vencido`);
    comprobar(pacto.jugadores[0] !== pacto.jugadores[1], `${pacto.id}: consigo mismo`);
    comprobar(
      pacto.jugadores.every((id) => activos.includes(id)),
      `${pacto.id}: con un eliminado`,
    );
  }
  for (const id of activos) {
    const suyos = pactos.filter((p) => p.jugadores.includes(id)).length;
    comprobar(suyos <= 1, `${id}: ${suyos} alianzas`);
  }
  for (const { id, de, para } of propuestas) {
    comprobar(activos.includes(de) && activos.includes(para), `${id}: propuesta de un eliminado`);
  }
}

/** No se fía de la validación del motor: mira directamente la lista de pactos. */
function comprobarAtaque(estado: EstadoPartida, jugadorId: JugadorId, accion: Accion): void {
  if (accion.tipo !== 'atacar') return;
  const { dueno } = estado.territorios[accion.destino];
  const aliado =
    dueno !== null &&
    estado.pactos.some((p) => p.jugadores.includes(jugadorId) && p.jugadores.includes(dueno));
  comprobar(!aliado, `${jugadorId} ataca a su aliado ${dueno}`);
}

/** Lo que interesa de una partida además de su resultado. */
interface Medidas {
  alianzas: number;
  /** Territorios conquistados en cada ronda. */
  conquistas: number[];
  /** Quién iba en cabeza al acabar cada ronda; null si había empate. */
  lideres: (JugadorId | null)[];
}

function enCabeza({ jugadores, territorios }: EstadoPartida): JugadorId | null {
  const cuentas = jugadores
    .map(({ id }) => ({
      id,
      suyos: TERRITORIO_IDS.filter((t) => territorios[t].dueno === id).length,
    }))
    .sort((a, b) => b.suyos - a.suyos);
  const [primero, segundo] = cuentas;
  return primero && primero.suyos !== segundo?.suyos ? primero.id : null;
}

/** Cuántas veces pasa a ir en cabeza otro jugador. Los empates no cuentan. */
function cambiosDeLider(lideres: readonly (JugadorId | null)[]): number {
  const claros = lideres.filter((id) => id !== null);
  return claros.filter((id, i) => i > 0 && id !== claros[i - 1]).length;
}

/** Pregunta a todos los bots, una y otra vez, hasta que ninguno quiere nada más. */
function negociar(inicial: EstadoPartida, medidas: Medidas): EstadoPartida {
  let estado = inicial;
  let operaciones = 0;
  let hayCambios = true;
  while (hayCambios) {
    hayCambios = false;
    for (const { id } of inicial.jugadores) {
      const eleccion = motor.elegirDiplomaciaBot(motor.vistaPara(estado, id), estado.semilla);
      if (!eleccion) continue;
      comprobar(++operaciones <= MAXIMO_OPERACIONES, 'la negociación no termina nunca');
      const operacion = esquemaOperacion.parse(eleccion);
      const resultado = motor.aplicarDiplomacia(estado, id, operacion);
      if (!resultado.ok) {
        throw new Error(
          `operación rechazada ${JSON.stringify(operacion)}: ${resultado.error.mensaje}`,
        );
      }
      estado = resultado.estado;
      for (const e of resultado.eventos) {
        if (e.tipo === 'pactoFirmado') medidas.alianzas++;
      }
      comprobarPactos(estado);
      hayCambios = true;
    }
  }
  comprobar(estado.propuestas.length === 0, 'un bot ha dejado una propuesta sin responder');
  return estado;
}

function jugar(
  semilla: number,
  cuadrantes: readonly Cuadrante[],
): { final: EstadoPartida; medidas: Medidas } {
  const participantes = Array.from({ length: cuadrantes.length }, (_, i): ParticipanteInicial => {
    const id: JugadorId = `j${i + 1}`;
    return { id, apodo: `Bot ${i + 1}`, esBot: true };
  });
  let { estado } = crearPartidaEn(cuadrantes, { semilla, participantes });
  let turno = 0;
  let accionesDelTurno = 0;
  const medidas: Medidas = { alianzas: 0, conquistas: [], lideres: [] };
  comprobarEstado(estado);

  while (estado.fase === 'enCurso') {
    const { jugadorId, numero } = estado.turno;
    const esTurnoNuevo = numero !== turno;
    if (esTurnoNuevo) estado = negociar(estado, medidas);
    const vista = motor.vistaPara(estado, jugadorId);
    if (esTurnoNuevo) {
      comprobar(numero > turno, 'el número de turno no avanza');
      turno = numero;
      accionesDelTurno = 0;
      // Validar los esquemas completos es caro: basta con una vez por turno.
      esquemaEstado.parse(estado);
      esquemaVista.parse(vista);
    }
    comprobar(++accionesDelTurno <= MAXIMO_ACCIONES_POR_TURNO, 'el turno no termina nunca');

    const accion = esquemaAccion.parse(motor.elegirAccionBot(vista, estado.semilla));
    comprobarAtaque(estado, jugadorId, accion);
    const resultado = motor.aplicarAccion(estado, jugadorId, accion);
    if (!resultado.ok) {
      throw new Error(`acción rechazada ${JSON.stringify(accion)}: ${resultado.error.mensaje}`);
    }
    const { ronda } = estado;
    if (resultado.estado.ronda > ronda) medidas.lideres.push(enCabeza(resultado.estado));
    if (accion.tipo === 'atacar') {
      medidas.conquistas[ronda - 1] = (medidas.conquistas[ronda - 1] ?? 0) + 1;
    }
    estado = resultado.estado;
    comprobarEstado(estado);
    comprobarPactos(estado);
  }
  medidas.lideres.push(enCabeza(estado));
  return { final: estado, medidas };
}

const porcentaje = (parte: number, total: number) =>
  total === 0 ? '–' : `${((100 * parte) / total).toFixed(1)} %`;

/**
 * Con 2 jugadores, una de cada dos partidas intercambia los cuadrantes: si no, el primero en jugar
 * siempre estaría en el mismo sitio. Con 4 se usa siempre el reparto real.
 */
function cuadrantesDe(semilla: number, numJugadores: 2 | 4): readonly Cuadrante[] {
  const cuadrantes: readonly Cuadrante[] = CUADRANTES_POR_JUGADORES[numJugadores];
  return numJugadores === 2 && semilla % 2 === 0 ? cuadrantes.toReversed() : cuadrantes;
}

function simular(numJugadores: 2 | 4, partidas: number): void {
  const reparto = CUADRANTES_POR_JUGADORES[numJugadores];
  const asientos = [...reparto.keys()];
  /** Partidas jugadas y ganadas con cada asiento en cada cuadrante. */
  const casillas = asientos.flatMap((asiento) =>
    reparto.map((cuadrante) => ({ asiento, cuadrante, jugadas: 0, ganadas: 0 })),
  );
  const motivos = new Map<string, number>();
  let alianzas = 0;
  let cambios = 0;
  const conquistas: number[] = [];
  const partidasEnRonda: number[] = [];
  let empates = 0;
  let rondas = 0;

  for (let semilla = 1; semilla <= partidas; semilla++) {
    const cuadrantes = cuadrantesDe(semilla, numJugadores);
    let partida: ReturnType<typeof jugar>;
    try {
      partida = jugar(semilla, cuadrantes);
    } catch (causa) {
      throw new Error(`Fallo con semilla ${semilla} y cuadrantes ${cuadrantes.join()}`, {
        cause: causa,
      });
    }
    const { final, medidas } = partida;
    alianzas += medidas.alianzas;
    cambios += cambiosDeLider(medidas.lideres);
    for (let i = 0; i < final.ronda; i++) {
      conquistas[i] = (conquistas[i] ?? 0) + (medidas.conquistas[i] ?? 0);
      partidasEnRonda[i] = (partidasEnRonda[i] ?? 0) + 1;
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

  const margen = 196 * Math.sqrt((1 / numJugadores) * (1 - 1 / numJugadores) * (1 / partidas));
  console.log(
    `\n${numJugadores} jugadores · ${partidas} partidas · victorias (margen ±${margen.toFixed(1)})`,
  );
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
  const porPartida = (n: number) => (n / partidas).toFixed(2);
  console.log(`  Alianzas por partida: ${porPartida(alianzas)}`);
  console.log(`  Cambios de quien va en cabeza: ${porPartida(cambios)} por partida`);
  const porRonda = conquistas.map((n, i) => (n / (partidasEnRonda[i] ?? 1)).toFixed(1));
  console.log(`  Conquistas en cada ronda: ${porRonda.join(' · ')}`);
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

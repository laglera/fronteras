import { parseArgs } from 'node:util';
import {
  BALANCE,
  REPARTOS,
  TERRITORIO_IDS,
  esquemaAccion,
  esquemaEstado,
  esquemaOperacion,
  esquemaVista,
  type Accion,
  type EstadoPartida,
  type JugadorId,
  type ParticipanteInicial,
} from '@fronteras/shared';
import { motor } from '../src/index';
import { crearPartidaCon } from '../src/partida';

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
    comprobar(
      t.tropas >= BALANCE.partida.guarnicion,
      `${id}: solo quedan ${t.tropas} tropas`,
    );
  }
  for (const j of estado.jugadores) {
    comprobar(
      Number.isInteger(j.tropasNuevas) && j.tropasNuevas >= 0,
      `${j.id}: ${j.tropasNuevas} tropas nuevas`,
    );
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
  const aliado = estado.pactos.some(
    (p) => p.jugadores.includes(jugadorId) && p.jugadores.includes(dueno),
  );
  comprobar(!aliado, `${jugadorId} ataca a su aliado ${dueno}`);
}

interface Opciones {
  alianzas: boolean;
  /** El jugador j1 solo refuerza: sirve para ver que defenderse sin más no gana. */
  pasivo: boolean;
}

/** Lo que interesa de una partida además de su resultado. */
interface Medidas {
  alianzas: number;
  /** Territorios conquistados en cada ronda. */
  conquistas: number[];
  /** Quién iba en cabeza al acabar cada ronda; null si había empate. */
  lideres: (JugadorId | null)[];
  /** Ronda en la que cae el primero, si cae alguien. */
  primeraEliminacion: number | null;
  /** Rondas en las que tres jugadores quitan territorios al mismo. */
  tresContraUno: number;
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
  numJugadores: 2 | 4,
  reparto: number,
  opciones: Opciones,
): { inicio: EstadoPartida; final: EstadoPartida; medidas: Medidas } {
  const participantes = Array.from({ length: numJugadores }, (_, i): ParticipanteInicial => {
    const id: JugadorId = `j${i + 1}`;
    return { id, apodo: `Bot ${i + 1}`, esBot: true };
  });
  const inicio = crearPartidaCon(reparto, { semilla, participantes }).estado;
  let estado = inicio;
  let turno = 0;
  let accionesDelTurno = 0;
  const medidas: Medidas = {
    alianzas: 0,
    conquistas: [],
    lideres: [],
    primeraEliminacion: null,
    tresContraUno: 0,
  };
  /** Quién ha quitado algo a quién en la ronda. */
  let ataques = new Set<string>();
  const contarAtaques = () => {
    for (const { id } of estado.jugadores) {
      const atacantes = [...ataques].filter((a) => a.endsWith(`>${id}`)).length;
      if (atacantes === 3) medidas.tresContraUno++;
    }
    ataques = new Set();
  };
  comprobarEstado(estado);

  while (estado.fase === 'enCurso') {
    const { jugadorId, numero } = estado.turno;
    const esTurnoNuevo = numero !== turno;
    if (esTurnoNuevo && opciones.alianzas) estado = negociar(estado, medidas);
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

    const quieto = opciones.pasivo && jugadorId === 'j1';
    const accion = esquemaAccion.parse(
      quieto ? { tipo: 'terminarTurno' } : motor.elegirAccionBot(vista, estado.semilla),
    );
    comprobarAtaque(estado, jugadorId, accion);
    const resultado = motor.aplicarAccion(estado, jugadorId, accion);
    if (!resultado.ok) {
      throw new Error(`acción rechazada ${JSON.stringify(accion)}: ${resultado.error.mensaje}`);
    }
    const { ronda } = estado;
    if (resultado.estado.ronda > ronda) {
      medidas.lideres.push(enCabeza(resultado.estado));
      contarAtaques();
    }
    if (accion.tipo === 'atacar') {
      medidas.conquistas[ronda - 1] = (medidas.conquistas[ronda - 1] ?? 0) + 1;
    }
    for (const e of resultado.eventos) {
      if (e.tipo === 'conquista') ataques.add(`${e.jugadorId}>${e.defensor}`);
      if (e.tipo === 'jugadorEliminado') medidas.primeraEliminacion ??= ronda;
    }
    estado = resultado.estado;
    comprobarEstado(estado);
    comprobarPactos(estado);
  }
  medidas.lideres.push(enCabeza(estado));
  contarAtaques();
  return { inicio, final: estado, medidas };
}

const porcentaje = (parte: number, total: number) =>
  total === 0 ? '–' : `${((100 * parte) / total).toFixed(1)} %`;

/** La zona del reparto que le ha tocado a un jugador. */
function zonaDe(inicio: EstadoPartida, id: JugadorId, numJugadores: 2 | 4): number {
  const suyo = TERRITORIO_IDS.findIndex((t) => inicio.territorios[t].dueno === id);
  return Number(REPARTOS[numJugadores][inicio.reparto]?.zonas[suyo]);
}

function simular(numJugadores: 2 | 4, partidas: number, opciones: Opciones): void {
  const repartos = REPARTOS[numJugadores];
  /** Partidas ganadas desde cada asiento. */
  const ganadas = Array.from({ length: numJugadores }, () => 0);
  /** Y desde cada zona de cada reparto. */
  const porZona = repartos.map(() => Array.from({ length: numJugadores }, () => 0));
  const jugadas = repartos.map(() => 0);
  const motivos = new Map<string, number>();
  let alianzas = 0;
  let cambios = 0;
  const conquistas: number[] = [];
  const partidasEnRonda: number[] = [];
  const caidas: number[] = Array.from({ length: BALANCE.partida.rondas }, () => 0);
  let empates = 0;
  let rondas = 0;
  let tresContraUno = 0;
  let ganaPasivo = 0;

  for (let semilla = 1; semilla <= partidas; semilla++) {
    const reparto = semilla % repartos.length;
    let partida: ReturnType<typeof jugar>;
    try {
      partida = jugar(semilla, numJugadores, reparto, opciones);
    } catch (causa) {
      throw new Error(`Fallo con semilla ${semilla} y reparto ${reparto}`, { cause: causa });
    }
    const { inicio, final, medidas } = partida;
    alianzas += medidas.alianzas;
    cambios += cambiosDeLider(medidas.lideres);
    if (medidas.tresContraUno > 0) tresContraUno++;
    const caida = medidas.primeraEliminacion;
    if (caida !== null) caidas[caida - 1] = (caidas[caida - 1] ?? 0) + 1;
    for (let i = 0; i < final.ronda; i++) {
      conquistas[i] = (conquistas[i] ?? 0) + (medidas.conquistas[i] ?? 0);
      partidasEnRonda[i] = (partidasEnRonda[i] ?? 0) + 1;
    }
    const { resultado } = final;
    const ganador = final.jugadores.find((j) => j.id === resultado?.ganador);
    if (ganador) {
      ganadas[ganador.asiento] = (ganadas[ganador.asiento] ?? 0) + 1;
      jugadas[reparto] = (jugadas[reparto] ?? 0) + 1;
      const zonas = porZona[reparto] ?? [];
      const zona = zonaDe(inicio, ganador.id, numJugadores);
      zonas[zona] = (zonas[zona] ?? 0) + 1;
      if (ganador.id === 'j1') ganaPasivo++;
    } else empates++;
    if (resultado) motivos.set(resultado.motivo, (motivos.get(resultado.motivo) ?? 0) + 1);
    rondas += final.ronda;
  }

  const margen = 196 * Math.sqrt((1 / numJugadores) * (1 - 1 / numJugadores) * (1 / partidas));
  const variante = `${opciones.alianzas ? '' : ' · sin alianzas'}${opciones.pasivo ? ' · con uno que solo se defiende' : ''}`;
  console.log(
    `\n${numJugadores} jugadores · ${partidas} partidas${variante} · victorias (margen ±${margen.toFixed(1)})`,
  );
  for (const [asiento, suyas] of ganadas.entries()) {
    console.log(`  Asiento ${asiento + 1}: ${porcentaje(suyas, partidas).padStart(6)}`);
  }
  if (opciones.pasivo) {
    console.log(`  Quien solo se defiende: ${porcentaje(ganaPasivo, partidas)}`);
    return;
  }
  const partes = porZona.flatMap((zonas, i) =>
    zonas.map((n, zona) => ({
      reparto: i,
      zona,
      parte: (100 * n) / Math.max(1, jugadas[i] ?? 0),
      extra: repartos[i]?.extra[zona] ?? 0,
    })),
  );
  partes.sort((a, b) => a.parte - b.parte);
  const cual = (p: (typeof partes)[number] | undefined) =>
    p ? `${p.parte.toFixed(1)} % (reparto ${p.reparto}, zona ${p.zona}, +${p.extra})` : '–';
  const porReparto = Math.floor(partidas / repartos.length);
  console.log(
    `  Por zona, ${porReparto} partidas en cada uno de los ${repartos.length} repartos: de ${cual(partes[0])} a ${cual(partes.at(-1))}`,
  );
  console.log(`  Empates: ${porcentaje(empates, partidas)}`);
  console.log(`  Duración media: ${(rondas / partidas).toFixed(1)} rondas`);
  const porPartida = (n: number) => (n / partidas).toFixed(2);
  console.log(`  Alianzas por partida: ${porPartida(alianzas)}`);
  console.log(`  Cambios de quien va en cabeza: ${porPartida(cambios)} por partida`);
  const porRonda = conquistas.map((n, i) => (n / (partidasEnRonda[i] ?? 1)).toFixed(1));
  console.log(`  Conquistas en cada ronda: ${porRonda.join(' · ')}`);
  if (numJugadores > 2) {
    let suma = 0;
    const acumuladas = caidas.map((n) => porcentaje((suma += n), partidas));
    console.log(`  Ya ha caído alguien al acabar cada ronda: ${acumuladas.join(' · ')}`);
    console.log(
      `  En alguna ronda, tres quitan territorios al mismo: ${porcentaje(tresContraUno, partidas)}`,
    );
  }
  const detalle = [...motivos].map(([motivo, n]) => `${motivo} ${porcentaje(n, partidas)}`);
  console.log(`  Final: ${detalle.join(', ')}`);
}

const OPCIONES = {
  partidas: { type: 'string', default: '1000' },
  /** 2 o 4. Sin ella, los dos. */
  jugadores: { type: 'string' },
  'sin-alianzas': { type: 'boolean', default: false },
  pasivo: { type: 'boolean', default: false },
} as const;

try {
  const { values } = parseArgs({ options: OPCIONES });
  const partidas = Number(values.partidas);
  if (!Number.isInteger(partidas) || partidas < 1) {
    throw new Error('--partidas debe ser un número entero mayor que 0.');
  }
  for (const numJugadores of [2, 4] as const) {
    if (values.jugadores !== undefined && Number(values.jugadores) !== numJugadores) continue;
    simular(numJugadores, partidas, {
      alianzas: !values['sin-alianzas'],
      pasivo: values.pasivo,
    });
  }
  console.log('\nTodas las partidas han terminado sin errores.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

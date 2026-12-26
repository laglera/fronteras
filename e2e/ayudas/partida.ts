import { motor } from '@fronteras/engine';
import { VECINOS, type JugadorId, type TerritorioId, type VistaPartida } from '@fronteras/shared';
import { expect } from '@playwright/test';
import { comprobarPrivacidad } from './buzon';
import { Conexion } from './conexion';
import type { Persona } from './persona';

/** Reúne a varias personas en una sala privada, con el enlace, y empieza la partida. */
export async function empezarPartida(
  personas: readonly Persona[],
  bots = 0,
  enSala?: () => Promise<void>,
): Promise<string> {
  const [anfitrion, ...invitados] = personas as [Persona, ...Persona[]];
  const codigo = await anfitrion.crearPartida();
  for (const invitado of invitados) await invitado.entrarPorEnlace(codigo);
  const reunidos = (n: number) =>
    expect(
      anfitrion.page.getByRole('heading', { name: new RegExp(`^${n} participantes? de 4$`) }),
    ).toBeVisible();
  await reunidos(personas.length);
  for (let i = 1; i <= bots; i++) {
    await anfitrion.pulsar(anfitrion.page.getByRole('button', { name: 'Añadir un bot' }));
    await reunidos(personas.length + i);
  }
  await enSala?.();
  await anfitrion.pulsar(anfitrion.page.getByRole('button', { name: 'Empezar la partida' }));
  for (const p of personas) {
    await p.esperar('el comienzo de la partida', () => p.vistaActual !== null);
    await p.barra.waitFor();
  }
  return codigo;
}

/** Fronteras entre dos jugadores: de un territorio del primero a otro del segundo. */
export function fronteras(vista: VistaPartida, a: JugadorId, b: JugadorId) {
  return Object.values(vista.territorios)
    .filter((t) => t.dueno === a)
    .flatMap(({ id }) =>
      VECINOS[id]
        .filter((v) => vista.territorios[v].dueno === b)
        .map((destino): { origen: TerritorioId; destino: TerritorioId } => ({ origen: id, destino })),
    );
}

/** Juega un turno con las jugadas que haría un bot, pero dadas desde la interfaz. */
export async function jugarTurno(p: Persona, maximo = 12): Promise<void> {
  await p.rechazarTodo();
  const semilla = p.vista.turno.numero;
  for (let i = 0; i < maximo; i++) {
    const accion = motor.elegirAccionBot(p.vista, semilla);
    if (accion.tipo === 'terminarTurno') break;
    await p.ordenar(accion);
    if (p.terminada) return;
  }
  await p.terminarTurno();
}

export const sonVecinas = ([a, b]: readonly [Persona, Persona]) =>
  fronteras(a.vista, a.jugadorId!, b.jugadorId!).length > 0;

/**
 * Empieza una partida y la juega hasta que se da la situación buscada en el turno de alguien. Según
 * el reparto, dos jugadores pueden no ser vecinos hasta que se juega un poco. Devuelve el código.
 */
export async function jugarHasta(
  personas: readonly Persona[],
  bots: number,
  listo: (leToca: Persona) => boolean,
): Promise<string> {
  for (let sala = 0; sala < 12; sala++) {
    const codigo = await empezarPartida(personas, bots);
    for (let turno = 0; turno < 4 * personas.length; turno++) {
      const { leToca } = await siguiente(personas);
      if (!leToca) break;
      if (listo(leToca)) return codigo;
      await jugarTurno(leToca);
    }
  }
  throw new Error('En ninguna partida se ha llegado a la situación buscada.');
}

interface Opciones {
  /** Se llama en cada turno de una persona. Si devuelve true, ya lo ha terminado. */
  alTurno?: (p: Persona) => Promise<boolean | void>;
  /** Órdenes por turno a partir de la cuarta ronda, para no alargar la prueba. */
  ordenesDespues?: number;
}

const RONDAS_ENTERAS = 3;

/** Juega hasta el final con todas las personas. */
export async function jugarHastaElFinal(
  personas: readonly Persona[],
  { alTurno, ordenesDespues = 3 }: Opciones = {},
): Promise<void> {
  const inicio = Date.now();
  while (!personas.every((p) => p.terminada)) {
    const { leToca } = await siguiente(personas);
    if (!leToca) continue;
    const { ronda } = leToca.vista;
    if (await alTurno?.(leToca)) continue;
    await jugarTurno(leToca, ronda <= RONDAS_ENTERAS ? undefined : ordenesDespues);
    const s = Math.round((Date.now() - inicio) / 1000);
    console.log(`  ronda ${ronda}: ha jugado ${leToca.nombre} (${s} s)`);
  }
}

/**
 * Llega al final en unos segundos, pasando todos los turnos. Lo hace otra conexión de cada persona,
 * como si tuviera otra pestaña: su página solo mira.
 */
export async function acabarPronto(personas: readonly Persona[]): Promise<void> {
  const codigo = personas[0]!.sala!.codigo;
  const dobles = await Promise.all(
    personas.map((p) => Conexion.entrar(p.nombre, codigo, [...p.tokens].at(-1))),
  );
  for (const d of dobles) await d.esperar('la partida', () => d.vistaActual !== null);
  while (!dobles.some((d) => d.terminada)) {
    await Promise.any(dobles.map((d) => d.esperar('su turno', () => d.leToca || d.terminada)));
    const d = dobles.find((d) => d.leToca);
    if (!d) continue;
    const { version } = d;
    d.accion({ tipo: 'terminarTurno' });
    await d.esperar('el turno siguiente', () => d.version > version);
  }
  for (const p of personas) await p.esperar('el final', () => p.terminada);
  for (const d of dobles) d.cerrar();
}

/** Espera a que le toque a alguien o a que acabe la partida para todos. */
async function siguiente(personas: readonly Persona[]): Promise<{ leToca: Persona | null }> {
  const buscar = () => personas.find((p) => p.leToca) ?? null;
  // Tres bots seguidos pueden tardar más de un minuto.
  const espera = personas.map((p) =>
    p.esperar('su turno o el final', () => p.leToca || p.terminada, 200_000),
  );
  if (personas.some((p) => p.terminada)) await Promise.all(espera);
  else await Promise.any(espera);
  for (const e of espera) e.catch(() => {});
  return { leToca: buscar() };
}

/** Las pantallas finales cuentan lo mismo y coinciden con el resultado del servidor. */
export async function comprobarFinales(personas: readonly Persona[]): Promise<void> {
  for (const p of personas) {
    const { resultado } = p.vista;
    if (!resultado) throw new Error('La partida ha terminado sin resultado.');
    expect(resultado).toEqual(personas[0]!.vista.resultado);
    const apodo = (id: JugadorId) => (id === p.jugadorId ? 'Tú' : p.jugador(id).apodo);
    const final = await p.leerFinal();
    expect(final.titulo).toBe(
      resultado.ganador === null
        ? 'Empate'
        : resultado.ganador === p.jugadorId
          ? 'Has ganado'
          : `Gana ${apodo(resultado.ganador)}`,
    );
    expect(final.filas.map((f) => [f[0], ...f.slice(-2)])).toEqual(
      resultado.clasificacion.map((c) => [
        apodo(c.jugadorId),
        String(c.territorios),
        String(c.tropas),
      ]),
    );
    console.log(`  pantalla final de ${p.nombre}: ${final.titulo}. ${final.motivo}`);
  }
}

/** Ni errores en la consola, ni excepciones, ni rechazos del servidor, ni datos ajenos. */
export function comprobarLimpieza(personas: readonly Persona[]): void {
  for (const p of personas) {
    expect(p.fallos, `errores en la página de ${p.nombre}`).toEqual([]);
    expect(p.errores(), `órdenes rechazadas a ${p.nombre}`).toEqual([]);
    const ordenes = Object.groupBy(p.enviados, (m) => m.accion?.tipo ?? m.t);
    console.log(
      `  ${p.nombre} ha enviado: ` +
        Object.entries(ordenes)
          .map(([tipo, lista]) => `${tipo} ${lista?.length}`)
          .join(', '),
    );
    console.log(
      `  ${p.nombre}: ${p.conquistas.length} conquistas; territorios elegidos ` +
        `${p.toques} veces tocando y ${p.porTeclado} con el teclado, ` +
        `con ${p.encuadres} cambios de encuadre del mapa; ` +
        `${new Set(p.avisosConsola).size} avisos distintos en la consola`,
    );
    for (const aviso of new Set(p.avisosConsola)) console.log(`    aviso: ${aviso.slice(0, 200)}`);
  }
  comprobarPrivacidad(personas);
}

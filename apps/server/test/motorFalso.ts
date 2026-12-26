import {
  TERRITORIO_IDS,
  type CodigoMotor,
  type EstadoPartida,
  type Evento,
  type Fallo,
  type Motor,
  type TerritorioId,
} from '@fronteras/shared';

/*
 * Motor con las reglas justas para probar el servidor: se refuerza sin límites salvo en `AJENO`, los
 * turnos rotan, los pactos no tienen condiciones y cualquier ataque gana la partida. `mover` falla a
 * propósito. Los bots solo terminan su turno.
 */

const SIN_TROPAS = { tropas: 0, porTerritorios: 0, continentes: [] };

/** Reforzar aquí siempre se rechaza. */
export const AJENO: TerritorioId = 'egipto-y-libia';

export const DETALLE_INTERNO = 'detalle interno del motor';

const fallo = (codigo: CodigoMotor): Fallo => ({
  ok: false,
  error: { codigo, mensaje: `Rechazado: ${codigo}.` },
});

function porTerritorio<T>(crear: (id: TerritorioId) => T): Record<TerritorioId, T> {
  return Object.fromEntries(TERRITORIO_IDS.map((id) => [id, crear(id)])) as Record<TerritorioId, T>;
}

const sinUsar = () => {
  throw new Error('El servidor no debería usar esta función.');
};

export const motorFalso: Motor = {
  crearPartida({ semilla, participantes }) {
    const primero = participantes[0]!.id;
    const estado: EstadoPartida = {
      fase: 'enCurso',
      ronda: 1,
      turno: { jugadorId: primero, numero: 1 },
      jugadores: participantes.map((p, asiento) => ({
        ...p,
        asiento,
        color: p.color ?? asiento,
        salida: { turno: 0, zona: 0 },
        tropasNuevas: 10,
        eliminado: false,
        turnosTerminados: 0,
        sinPactosHastaRonda: null,
      })),
      territorios: porTerritorio((id) => ({
        id,
        dueno: primero,
        tropas: 1,
        agotadas: 0,
      })),
      pactos: [],
      resultado: null,
      semilla,
      reparto: 0,
      propuestas: [],
      siguienteId: 1,
    };
    return {
      ok: true,
      estado,
      eventos: [
        { tipo: 'partidaIniciada', orden: participantes.map((p) => p.id) },
        { tipo: 'turnoIniciado', jugadorId: primero, ronda: 1, ...SIN_TROPAS },
      ],
    };
  },

  aplicarAccion(previo, jugadorId, accion) {
    if (previo.fase === 'terminada') return fallo('partidaTerminada');
    if (previo.turno.jugadorId !== jugadorId) return fallo('noEsTuTurno');
    const estado = structuredClone(previo);
    const eventos: Evento[] = [];
    switch (accion.tipo) {
      case 'reforzar':
        if (accion.territorio === AJENO) return fallo('territorioAjeno');
        estado.territorios[accion.territorio].tropas += accion.tropas;
        eventos.push({
          tipo: 'refuerzo',
          jugadorId,
          territorio: accion.territorio,
          tropas: accion.tropas,
          automatica: false,
        });
        break;
      case 'mover':
        throw new Error(`${DETALLE_INTERNO}, semilla ${previo.semilla}`);
      case 'atacar':
        estado.fase = 'terminada';
        estado.resultado = { ganador: jugadorId, motivo: 'dominio', clasificacion: [] };
        eventos.push({ tipo: 'partidaTerminada', resultado: estado.resultado });
        break;
      case 'terminarTurno': {
        const i = estado.jugadores.findIndex((j) => j.id === jugadorId);
        estado.jugadores[i]!.turnosTerminados++;
        const siguiente = estado.jugadores[(i + 1) % estado.jugadores.length]!.id;
        if (i === estado.jugadores.length - 1) estado.ronda++;
        estado.turno = { jugadorId: siguiente, numero: previo.turno.numero + 1 };
        eventos.push(
          { tipo: 'turnoTerminado', jugadorId },
          { tipo: 'turnoIniciado', jugadorId: siguiente, ronda: estado.ronda, ...SIN_TROPAS },
        );
        break;
      }
    }
    return { ok: true, estado, eventos };
  },

  aplicarDiplomacia(previo, jugadorId, operacion) {
    const estado = structuredClone(previo);
    switch (operacion.tipo) {
      case 'proponer': {
        const propuesta = {
          id: `p${estado.siguienteId++}`,
          de: jugadorId,
          para: operacion.para,
          caducaConTurnos: 1,
        };
        estado.propuestas.push(propuesta);
        return { ok: true, estado, eventos: [{ tipo: 'pactoPropuesto', propuesta }] };
      }
      case 'responder': {
        const propuesta = estado.propuestas.find(
          (p) => p.id === operacion.propuestaId && p.para === jugadorId,
        );
        if (!propuesta) return fallo('propuestaDesconocida');
        estado.propuestas = estado.propuestas.filter((p) => p !== propuesta);
        if (!operacion.aceptar) {
          return { ok: true, estado, eventos: [{ tipo: 'pactoRechazado', propuesta }] };
        }
        const pacto: EstadoPartida['pactos'][number] = {
          id: propuesta.id,
          jugadores: [propuesta.de, propuesta.para],
          hastaRonda: 4,
          canceladoPor: null,
        };
        estado.pactos.push(pacto);
        return { ok: true, estado, eventos: [{ tipo: 'pactoFirmado', pacto }] };
      }
      default:
        return fallo('pactoDesconocido');
    }
  },

  vistaPara({ semilla: _semilla, reparto: _reparto, siguienteId: _id, ...publico }, yo) {
    return {
      ...publico,
      yo,
      jugadores: publico.jugadores.map((j) => ({
        ...j,
        numTerritorios: 0,
        numTropas: 0,
        tropasPorTurno: 0,
        continentes: [],
      })),
      propuestas: publico.propuestas.filter((p) => p.de === yo || p.para === yo),
    };
  },

  eventosPara(eventos, jugadorId) {
    return eventos.filter(
      (e) =>
        !('propuesta' in e) || e.propuesta.de === jugadorId || e.propuesta.para === jugadorId,
    );
  },

  comprobarDiplomacia: sinUsar,
  coste: sinUsar,
  opcionesTerritorio: sinUsar,
  // Cada prueba los cambia si necesita otra cosa.
  elegirAccionBot: () => ({ tipo: 'terminarTurno' }),
  elegirDiplomaciaBot: () => null,
};

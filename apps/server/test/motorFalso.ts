import {
  MAPA,
  TERRITORIO_IDS,
  type CodigoMotor,
  type EstadoPartida,
  type Evento,
  type Fallo,
  type Motor,
  type TerritorioId,
} from '@fronteras/shared';

/*
 * Motor con las reglas justas para probar el servidor: se recluta sin límites, los turnos rotan,
 * los pactos no tienen condiciones y cualquier ataque gana la partida. `mover` falla a propósito.
 * Los bots solo terminan su turno.
 */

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
        capital: null,
        oro: 10,
        comida: 10,
        eliminado: false,
        turnosTerminados: 0,
        sinPactosHastaRonda: null,
      })),
      territorios: porTerritorio((id) => ({
        id,
        dueno: null,
        tropas: 1,
        agotadas: 0,
        poblacion: MAPA[id].poblacionInicial,
        lealtad: 60,
        fortificacion: 0,
        reclutadasEsteTurno: 0,
      })),
      pactos: [],
      resultado: null,
      semilla,
      azar: semilla,
      propuestas: [],
      siguienteId: 1,
    };
    return {
      ok: true,
      estado,
      eventos: [
        { tipo: 'partidaIniciada', orden: participantes.map((p) => p.id) },
        { tipo: 'turnoIniciado', jugadorId: primero, ronda: 1, oro: 0, comida: 0 },
      ],
    };
  },

  aplicarAccion(previo, jugadorId, accion) {
    if (previo.fase === 'terminada') return fallo('partidaTerminada');
    if (previo.turno.jugadorId !== jugadorId) return fallo('noEsTuTurno');
    const estado = structuredClone(previo);
    const eventos: Evento[] = [];
    switch (accion.tipo) {
      case 'reclutar':
        estado.territorios[accion.territorio].tropas += accion.tropas;
        eventos.push({
          tipo: 'reclutamiento',
          jugadorId,
          territorio: accion.territorio,
          tropas: accion.tropas,
        });
        break;
      case 'fortificar':
        return fallo('oroInsuficiente');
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
          { tipo: 'turnoIniciado', jugadorId: siguiente, ronda: estado.ronda, oro: 0, comida: 0 },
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
          tipo: operacion.pacto,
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
          tipo: propuesta.tipo,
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

  vistaPara({ semilla: _semilla, azar: _azar, siguienteId: _id, ...publico }, yo) {
    return {
      ...publico,
      yo,
      jugadores: publico.jugadores.map((j) => ({
        ...j,
        puntos: 0,
        numTerritorios: 0,
        numTropas: 0,
        poblacionTotal: 0,
        prevision: { oro: 0, comida: 0, hambre: false },
      })),
      territorios: porTerritorio((id) => ({
        ...publico.territorios[id],
        guarnicion: 1,
        milicia: 0,
        conSuministro: false,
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
  prever: sinUsar,
  vistaPreviaCombate: sinUsar,
  opcionesTerritorio: sinUsar,
  // Cada prueba los cambia si necesita otra cosa.
  elegirAccionBot: () => ({ tipo: 'terminarTurno' }),
  elegirDiplomaciaBot: () => null,
};

import {
  BALANCE,
  VECINOS,
  type CodigoMotor,
  type ErrorMotor,
  type JugadorId,
  type OpcionesTerritorio,
  type TipoPacto,
  type VistaPartida,
  type VistaPreviaCombate,
} from '@fronteras/shared';
import type { Consultas } from '../motor/consultas';

/*
 * Respuestas de muestra para la demostración. No siguen las fórmulas del juego: solo dan casos
 * variados para comprobar cómo se enseñan.
 */

const error = (codigo: CodigoMotor, mensaje: string): ErrorMotor => ({ codigo, mensaje });
const NO_ES_TU_TURNO = error('noEsTuTurno', 'Ahora juega otra persona.');
const AJENO = error('territorioAjeno', 'Este territorio no es tuyo.');
const SIN_TROPAS = error('tropasInsuficientes', 'No te quedan tropas descansadas aquí.');

function errorAlFirmar(
  vista: VistaPartida,
  otro: JugadorId,
  tipo: TipoPacto,
): ErrorMotor | null {
  const { yo, pactos, ronda, jugadores } = vista;
  if (jugadores.filter((j) => !j.eliminado).length <= BALANCE.pactos.activosSinPactos)
    return error('pactosNoDisponibles', 'Con dos jugadores en juego no hay pactos.');
  const vetado = jugadores.find(
    (j) => (j.id === yo || j.id === otro) && (j.sinPactosHastaRonda ?? 0) >= ronda,
  );
  if (vetado)
    return error(
      'pactosVetados',
      vetado.id === yo
        ? `Por tu traición no puedes firmar pactos hasta que acabe la ronda ${vetado.sinPactosHastaRonda}.`
        : `${vetado.apodo} ha traicionado y no puede firmar pactos hasta que acabe la ronda ${vetado.sinPactosHastaRonda}.`,
    );
  const deTipo = pactos.filter((p) => p.tipo === tipo);
  if (deTipo.some((p) => p.jugadores.includes(yo) && p.jugadores.includes(otro)))
    return error('pactoDuplicado', 'Ya tenéis este pacto.');
  for (const quien of [yo, otro])
    if (deTipo.some((p) => p.jugadores.includes(quien)))
      return error(
        'limitePactos',
        quien === yo ? 'Ya tienes un pacto de este tipo.' : 'Ya tiene un pacto de este tipo.',
      );
  return null;
}

export const consultasSimuladas: Consultas = {
  opcionesTerritorio(tablero, jugadorId, id): OpcionesTerritorio {
    const t = tablero.territorios[id];
    const jugador = tablero.jugadores.find((j) => j.id === jugadorId);
    const general =
      t.dueno !== jugadorId ? AJENO : tablero.turno.jugadorId !== jugadorId ? NO_ES_TU_TURNO : null;
    const libres = Math.max(0, Math.min(t.tropas - 1, t.tropas - t.agotadas));
    const propios = VECINOS[id].filter((v) => tablero.territorios[v].dueno === jugadorId);
    const ajenos = VECINOS[id].filter((v) => tablero.territorios[v].dueno !== jugadorId);
    const oro = jugador?.oro ?? 0;
    return {
      reclutar: {
        maximo: 4,
        motivo: general ?? (oro < 2 ? error('oroInsuficiente', 'No tienes oro suficiente.') : null),
      },
      fortificar: {
        coste: 6,
        motivo:
          general ??
          (t.fortificacion > 1
            ? error('fortificacionMaxima', 'Ya tiene el máximo de fortificación.')
            : oro < 6
              ? error('oroInsuficiente', 'No tienes oro suficiente.')
              : null),
      },
      mover: {
        maximo: libres,
        destinos: propios,
        motivo:
          general ??
          (libres < 1
            ? SIN_TROPAS
            : propios.length
              ? null
              : error('noSonVecinos', 'No tienes territorios vecinos.')),
      },
      atacar: {
        maximo: libres,
        destinos: ajenos.map((territorio) => {
          const { dueno } = tablero.territorios[territorio];
          const pacto = tablero.pactos.some(
            (p) => dueno && p.jugadores.includes(dueno) && p.jugadores.includes(jugadorId),
          );
          return {
            territorio,
            motivo: pacto ? error('pactoVigente', 'Tenéis un pacto. Rómpelo antes de atacar.') : null,
          };
        }),
        motivo:
          general ??
          (libres < 1
            ? SIN_TROPAS
            : ajenos.length
              ? null
              : error('noSonVecinos', 'No hay ningún vecino al que atacar.')),
      },
    };
  },

  comprobarDiplomacia(vista, operacion) {
    switch (operacion.tipo) {
      case 'proponer': {
        const { para, pacto } = operacion;
        const enviada = vista.propuestas.some(
          (p) => p.de === vista.yo && p.para === para && p.tipo === pacto,
        );
        return (
          errorAlFirmar(vista, para, pacto) ??
          (enviada ? error('propuestaDuplicada', 'Ya se lo has propuesto.') : null)
        );
      }
      case 'responder': {
        const propuesta = vista.propuestas.find((p) => p.id === operacion.propuestaId);
        if (!propuesta) return error('propuestaDesconocida', 'Esa propuesta ya no existe.');
        return operacion.aceptar ? errorAlFirmar(vista, propuesta.de, propuesta.tipo) : null;
      }
      case 'cancelar':
      case 'traicionar': {
        const pacto = vista.pactos.find((p) => p.id === operacion.pactoId);
        if (!pacto) return error('pactoDesconocido', 'Ese pacto ya no existe.');
        return operacion.tipo === 'cancelar' && pacto.canceladoPor
          ? error('pactoYaCancelado', 'Ya está cancelado.')
          : null;
      }
    }
  },

  vistaPreviaCombate(tablero, _jugadorId, { destino, tropas }) {
    const t = tablero.territorios[destino];
    const guarnicion = 'guarnicion' in t ? Number(t.guarnicion) : 3;
    const margen = tropas - t.tropas;
    const base = {
      enviadas: tropas,
      ataque: { min: tropas * 0.85, max: tropas * 1.15 },
      defensa: { min: t.tropas * 0.9, max: t.tropas * 1.2 },
      tropasDefensoras: t.tropas,
      milicia: 1,
      apoyoAliado: 0,
      defensaTerreno: 1,
      defensaFortificacion: 1,
      conSuministro: true,
      guarnicionNecesaria: guarnicion,
      tropasParaOcupacionSegura: t.tropas + guarnicion + 3,
    };
    const caso: Pick<
      VistaPreviaCombate,
      'victoria' | 'probabilidadVictoria' | 'ocupacion' | 'probabilidadOcupacion' | 'supervivientes'
    > =
      margen <= 0
        ? {
            victoria: 'imposible',
            probabilidadVictoria: 0,
            ocupacion: 'imposible',
            probabilidadOcupacion: 0,
            supervivientes: null,
          }
        : margen < guarnicion
          ? {
              victoria: 'posible',
              probabilidadVictoria: 0.86,
              ocupacion: 'imposible',
              probabilidadOcupacion: 0,
              supervivientes: { min: Math.max(0, margen - 1), max: margen },
            }
          : margen < guarnicion + 3
            ? {
                victoria: 'segura',
                probabilidadVictoria: 1,
                ocupacion: 'posible',
                probabilidadOcupacion: 0.64,
                supervivientes: { min: margen - 1, max: margen + 1 },
              }
            : {
                victoria: 'segura',
                probabilidadVictoria: 1,
                ocupacion: 'segura',
                probabilidadOcupacion: 1,
                supervivientes: { min: margen, max: margen + 1 },
              };
    return { ok: true, previa: { ...base, ...caso } };
  },
};

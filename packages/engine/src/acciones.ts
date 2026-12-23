import {
  CONTINENTE_DE,
  type Accion,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type ResultadoMotor,
} from '@fronteras/shared';
import { comprobarFinal } from './final';
import { caducarPropuestas } from './pactos';
import { clonarEstado, faltanPara, jugadorDe } from './tablero';
import { avanzarTurno, reforzar, reforzarSobrantes } from './turno';
import { validarAccion } from './validacion';

type AccionDe<T extends Accion['tipo']> = Extract<Accion, { tipo: T }>;

function mover(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  { origen, destino, tropas }: AccionDe<'mover'>,
  eventos: Evento[],
): void {
  estado.territorios[origen].tropas -= tropas;
  estado.territorios[destino].tropas += tropas;
  estado.territorios[destino].agotadas += tropas;
  eventos.push({ tipo: 'movimiento', jugadorId, origen, destino, tropas });
}

/**
 * Cada tropa que defiende se lleva por delante a una atacante. Las demás ocupan el territorio, y la
 * validación ya garantiza que queda al menos una.
 */
function atacar(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  { origen, destino, tropas: enviadas }: AccionDe<'atacar'>,
  eventos: Evento[],
): void {
  const atacado = estado.territorios[destino];
  const { dueno: defensor, tropas: bajas } = atacado;
  eventos.push({ tipo: 'conquista', jugadorId, defensor, origen, destino, enviadas, bajas });
  estado.territorios[origen].tropas -= enviadas;
  atacado.dueno = jugadorId;
  atacado.tropas = enviadas - bajas;
  atacado.agotadas = atacado.tropas;
  const continente = CONTINENTE_DE[destino];
  const [falta, ...mas] = faltanPara(estado, jugadorId, continente);
  if (!falta) eventos.push({ tipo: 'continenteCompleto', jugadorId, continente });
  else if (!mas.length) eventos.push({ tipo: 'continenteCasi', jugadorId, continente, falta });
  comprobarFinal(estado, eventos);
}

export function aplicarAccion(
  estadoActual: EstadoPartida,
  jugadorId: JugadorId,
  accion: Accion,
): ResultadoMotor {
  const error = validarAccion(estadoActual, jugadorId, accion);
  if (error) return { ok: false, error };

  const estado = clonarEstado(estadoActual);
  const eventos: Evento[] = [];
  switch (accion.tipo) {
    case 'reforzar':
      reforzar(estado, jugadorId, accion.territorio, accion.tropas, false, eventos);
      break;
    case 'mover':
      mover(estado, jugadorId, accion, eventos);
      break;
    case 'atacar':
      atacar(estado, jugadorId, accion, eventos);
      break;
    case 'terminarTurno':
      reforzarSobrantes(estado, jugadorId, eventos);
      jugadorDe(estado, jugadorId).turnosTerminados++;
      eventos.push({ tipo: 'turnoTerminado', jugadorId });
      caducarPropuestas(estado, jugadorId, eventos);
      avanzarTurno(estado, eventos);
      break;
  }
  return { ok: true, estado, eventos };
}

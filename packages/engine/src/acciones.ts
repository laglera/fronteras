import {
  BALANCE,
  type Accion,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type ResultadoMotor,
} from '@fronteras/shared';
import { factorCombate, siguienteAzar } from './azar';
import { condicionesCombate, resolverCombate } from './combate';
import { comprobarFinal, perderCapital } from './final';
import { caducarPropuestas } from './pactos';
import { clonarEstado, jugadorDe, limitarLealtad } from './tablero';
import { avanzarTurno } from './turno';
import { poblacionGastada, validarAccion } from './validacion';

type AccionDe<T extends Accion['tipo']> = Extract<Accion, { tipo: T }>;

/** Un decimal, solo para mostrarlo. */
const paraMostrar = (valor: number) => Math.round(valor * 10) / 10;

function reclutar(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  { territorio: id, tropas }: AccionDe<'reclutar'>,
  eventos: Evento[],
): void {
  const territorio = estado.territorios[id];
  jugadorDe(estado, jugadorId).oro -= tropas * BALANCE.reclutar.oroPorTropa;
  territorio.poblacion -= poblacionGastada(tropas);
  territorio.tropas += tropas;
  territorio.reclutadasEsteTurno += tropas;
  eventos.push({ tipo: 'reclutamiento', jugadorId, territorio: id, tropas });
}

function fortificar(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  { territorio: id }: AccionDe<'fortificar'>,
  eventos: Evento[],
): void {
  const territorio = estado.territorios[id];
  jugadorDe(estado, jugadorId).oro -= BALANCE.fortificar.oroPorNivel;
  territorio.fortificacion++;
  eventos.push({
    tipo: 'fortificacion',
    jugadorId,
    territorio: id,
    nivel: territorio.fortificacion,
  });
}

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

function atacar(
  estado: EstadoPartida,
  jugadorId: JugadorId,
  accion: AccionDe<'atacar'>,
  eventos: Evento[],
): void {
  const { origen: idOrigen, destino: idDestino, tropas: enviadas } = accion;
  const origen = estado.territorios[idOrigen];
  const destino = estado.territorios[idDestino];
  const defensor = destino.dueno;

  const condiciones = condicionesCombate(estado, jugadorId, accion);
  const tiradaAtaque = siguienteAzar(estado.azar);
  const tiradaDefensa = siguienteAzar(tiradaAtaque.azar);
  estado.azar = tiradaDefensa.azar;
  const desenlace = resolverCombate(
    condiciones,
    factorCombate(tiradaAtaque.valor),
    factorCombate(tiradaDefensa.valor),
  );
  const { resultado, supervivientes, bajasAtacante, bajasDefensor } = desenlace;

  eventos.push({
    tipo: 'combate',
    informe: {
      atacante: jugadorId,
      defensor,
      origen: idOrigen,
      destino: idDestino,
      enviadas,
      ataque: paraMostrar(desenlace.ataque),
      defensa: paraMostrar(desenlace.defensa),
      tropasDefensoras: condiciones.tropasDefensoras,
      milicia: condiciones.milicia,
      apoyoAliado: condiciones.apoyoAliado,
      guarnicionNecesaria: condiciones.guarnicionNecesaria,
      resultado,
      bajasAtacante,
      bajasDefensor,
      supervivientes,
    },
  });

  origen.tropas -= enviadas;
  if (resultado === 'conquista') {
    const reglas = BALANCE.combate;
    destino.dueno = jugadorId;
    destino.tropas = supervivientes;
    destino.agotadas = supervivientes;
    destino.lealtad = reglas.lealtadTrasConquista;
    destino.poblacion = Math.max(1, Math.floor(destino.poblacion * reglas.poblacionTrasConquista));
    destino.fortificacion = Math.max(
      0,
      destino.fortificacion - reglas.fortificacionPerdidaTrasConquista,
    );
    if (defensor !== null && jugadorDe(estado, defensor).capital === idDestino) {
      perderCapital(estado, defensor, eventos);
    }
    comprobarFinal(estado, eventos);
    return;
  }

  origen.tropas += supervivientes;
  origen.agotadas += supervivientes;
  destino.tropas -= bajasDefensor;
  destino.agotadas = Math.min(destino.agotadas, destino.tropas);
  if (resultado === 'victoriaSinOcupacion') {
    destino.lealtad = limitarLealtad(destino.lealtad - BALANCE.combate.lealtadPerdidaSinOcupacion);
  }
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
    case 'reclutar':
      reclutar(estado, jugadorId, accion, eventos);
      break;
    case 'fortificar':
      fortificar(estado, jugadorId, accion, eventos);
      break;
    case 'mover':
      mover(estado, jugadorId, accion, eventos);
      break;
    case 'atacar':
      atacar(estado, jugadorId, accion, eventos);
      break;
    case 'terminarTurno':
      jugadorDe(estado, jugadorId).turnosTerminados++;
      eventos.push({ tipo: 'turnoTerminado', jugadorId });
      caducarPropuestas(estado, jugadorId, eventos);
      avanzarTurno(estado, eventos);
      break;
  }
  return { ok: true, estado, eventos };
}

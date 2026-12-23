import {
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type JugadorVista,
  type VistaPartida,
} from '@fronteras/shared';
import { clonarTablero, recuento } from './tablero';

/** Lo que ve un jugador. Se construye campo a campo para no filtrar datos internos. */
export function vistaPara(estado: EstadoPartida, jugadorId: JugadorId): VistaPartida {
  const publico = clonarTablero(estado);
  return {
    fase: publico.fase,
    ronda: publico.ronda,
    turno: publico.turno,
    pactos: publico.pactos,
    resultado: publico.resultado,
    yo: jugadorId,
    jugadores: publico.jugadores.map((jugador): JugadorVista => {
      const { territorios, tropas, tropasPorTurno, continentes } = recuento(publico, jugador.id);
      return {
        ...jugador,
        numTerritorios: territorios,
        numTropas: tropas,
        tropasPorTurno,
        continentes,
      };
    }),
    territorios: publico.territorios,
    propuestas: estado.propuestas
      .filter((p) => p.de === jugadorId || p.para === jugadorId)
      .map((p) => ({ ...p })),
  };
}

export function eventosPara(eventos: readonly Evento[], jugadorId: JugadorId): Evento[] {
  return eventos.filter((evento) => {
    switch (evento.tipo) {
      case 'pactoPropuesto':
      case 'pactoRechazado':
      case 'propuestaCaducada':
        return evento.propuesta.de === jugadorId || evento.propuesta.para === jugadorId;
      default:
        return true;
    }
  });
}

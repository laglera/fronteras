import {
  TERRITORIO_IDS,
  type EstadoPartida,
  type Evento,
  type JugadorId,
  type JugadorVista,
  type TerritorioId,
  type VistaPartida,
} from '@fronteras/shared';
import { territoriosConSuministro } from './suministro';
import { clonarTablero, guarnicion, milicia, recuento } from './tablero';
import { aplicarInicioDeTurno } from './turno';

/** Lo que ve un jugador. Se construye campo a campo para no filtrar datos internos. */
export function vistaPara(estado: EstadoPartida, jugadorId: JugadorId): VistaPartida {
  const publico = clonarTablero(estado);
  const conSuministro = new Set<TerritorioId>(
    publico.jugadores.flatMap((j) => [...territoriosConSuministro(publico, j.id)]),
  );

  return {
    fase: publico.fase,
    ronda: publico.ronda,
    turno: publico.turno,
    pactos: publico.pactos,
    resultado: publico.resultado,
    yo: jugadorId,
    jugadores: publico.jugadores.map((jugador): JugadorVista => {
      const { puntos, territorios, tropas, poblacion } = recuento(publico, jugador.id);
      return {
        ...jugador,
        puntos,
        numTerritorios: territorios,
        numTropas: tropas,
        poblacionTotal: poblacion,
        // El mismo cálculo que hará el turno, sobre una copia desechable.
        prevision: aplicarInicioDeTurno(clonarTablero(publico), jugador.id, []),
      };
    }),
    territorios: Object.fromEntries(
      TERRITORIO_IDS.map((id) => {
        const territorio = publico.territorios[id];
        return [
          id,
          {
            ...territorio,
            guarnicion: guarnicion(territorio),
            milicia: milicia(territorio),
            conSuministro: conSuministro.has(id),
          },
        ];
      }),
    ) as VistaPartida['territorios'],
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

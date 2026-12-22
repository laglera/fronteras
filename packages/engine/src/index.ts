import type { Motor } from '@fronteras/shared';
import { aplicarAccion } from './acciones';
import { elegirAccionBot } from './bot';
import { elegirDiplomaciaBot } from './botDiplomacia';
import { calcularVistaPrevia, condicionesCombate } from './combate';
import { aplicarDiplomacia, comprobarDiplomacia } from './diplomacia';
import { crearPartida } from './partida';
import { opcionesTerritorio, validarAccion } from './validacion';
import { prever } from './turno';
import { eventosPara, vistaPara } from './vista';

export const motor: Motor = {
  crearPartida,
  aplicarAccion,
  aplicarDiplomacia,
  comprobarDiplomacia,
  vistaPara,
  eventosPara,
  vistaPreviaCombate(tablero, jugadorId, ataque) {
    const error = validarAccion(tablero, jugadorId, { tipo: 'atacar', ...ataque });
    if (error) return { ok: false, error };
    return {
      ok: true,
      previa: calcularVistaPrevia(condicionesCombate(tablero, jugadorId, ataque)),
    };
  },
  prever,
  opcionesTerritorio,
  elegirAccionBot,
  elegirDiplomaciaBot,
};

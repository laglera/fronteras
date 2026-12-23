import type { Motor } from '@fronteras/shared';
import { aplicarAccion } from './acciones';
import { elegirAccionBot } from './bot';
import { elegirDiplomaciaBot } from './botDiplomacia';
import { aplicarDiplomacia, comprobarDiplomacia } from './diplomacia';
import { crearPartida } from './partida';
import { coste } from './tablero';
import { opcionesTerritorio } from './validacion';
import { eventosPara, vistaPara } from './vista';

export const motor: Motor = {
  crearPartida,
  aplicarAccion,
  aplicarDiplomacia,
  comprobarDiplomacia,
  vistaPara,
  eventosPara,
  coste,
  opcionesTerritorio,
  elegirAccionBot,
  elegirDiplomaciaBot,
};

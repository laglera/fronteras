import type { Motor } from '@fronteras/shared';

function pendiente(): never {
  throw new Error('Motor pendiente de implementar.');
}

export const motor: Motor = {
  crearPartida: pendiente,
  aplicarAccion: pendiente,
  aplicarDiplomacia: pendiente,
  vistaPara: pendiente,
  eventosPara: pendiente,
  vistaPreviaCombate: pendiente,
  opcionesTerritorio: pendiente,
  elegirAccionBot: pendiente,
  elegirDiplomaciaBot: pendiente,
};

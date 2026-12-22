import { motor } from '@fronteras/engine';
import type { Motor } from '@fronteras/shared';
import { createContext, useContext } from 'react';

/**
 * Único acceso de la interfaz a las reglas. Son consultas para informar al jugador: quien decide
 * lo que ocurre es siempre el servidor.
 */
export type Consultas = Pick<
  Motor,
  'opcionesTerritorio' | 'vistaPreviaCombate' | 'comprobarDiplomacia' | 'prever'
>;

export const ContextoConsultas = createContext<Consultas>(motor);
export const useConsultas = () => useContext(ContextoConsultas);

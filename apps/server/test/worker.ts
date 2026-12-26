import { PartidaBase } from '../src/partida';
import { motorFalso } from './motorFalso';

export { Aforo, Cola, default } from '../src/index';

export class Partida extends PartidaBase {
  protected readonly motor = motorFalso;
}

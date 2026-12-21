import { PartidaBase } from '../src/partida';
import { motorFalso } from './motorFalso';

export { default } from '../src/index';

export class Partida extends PartidaBase {
  protected readonly motor = motorFalso;
}

import type { ISkierSim, SkiInput, SkierState } from '../shared/contracts';
import { emptyInput } from './pilot';

export interface InputSource { drive(s: SkierState, dt: number, out: SkiInput): void }

const TICK = 1 / 60;

/**
 * Skijaš kojim upravlja računalo. Odluke donosi točno 60 puta u sekundi bez obzira na osvježavanje zaslona, pa isti
 * protivnik uvijek odvozi istu vožnju, a položaj između odluka ipak teče glatko.
 */
export class AutoSkier {
  private readonly input: SkiInput = emptyInput();
  private left = 0;

  constructor(readonly sim: ISkierSim, private readonly source: InputSource) {}

  get state(): SkierState { return this.sim.state; }

  update(dt: number): void {
    let rest = Math.min(dt, 0.25);
    while (rest > 1e-9) {
      if (this.left <= 1e-9) {
        this.left = TICK;
        if (this.sim.state.mode === 'fallen') this.sim.recover();
        this.source.drive(this.sim.state, TICK, this.input);
      }
      const step = Math.min(rest, this.left);
      this.sim.update(step, this.input);
      this.left -= step;
      rest -= step;
    }
  }
}

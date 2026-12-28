import type { IMountain, ISkierSim } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { SkierSim } from './skier';

export { SKI_STEP } from './skier';

export function createSkier(m: IMountain, cfg: PhysicsConfig): ISkierSim {
  return new SkierSim(m, cfg);
}

import type { IMountain, IRaceSession } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { createSkier } from '../physics';
import { createPisteSkier, type FreeSkierDriver, type FreeStyle } from './free';
import { openRaceSession, type RaceSessionOptions } from './session';

export { createAiDriver, type AiDriver, type AiDriverOptions } from './ai';
export type { FreeSkierDriver, FreeStyle } from './free';
export type { RaceSessionOptions } from './session';

/** Protivnici i skijaši na stazi voze doslovno isti model kao igrač; zato je ovo jedini uvoz iz drugog modula. */
export function createRaceSession(o: RaceSessionOptions): IRaceSession {
  return openRaceSession(o, createSkier);
}

/** Skijaš koji sam vozi niz stazu; `index` određuje stil, traku i početno mjesto (ponovljivo). */
export function createFreeSkierDriver(m: IMountain, cfg: PhysicsConfig, pisteId: string, index: number, style?: FreeStyle): FreeSkierDriver {
  return createPisteSkier(m, cfg, pisteId, index, style, createSkier(m, cfg));
}

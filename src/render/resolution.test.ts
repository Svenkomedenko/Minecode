import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from './resolution';

/** Vraća koliko je puta razlučivost promijenjena. */
function run(g: ResolutionGovernor, frames: number, dt: number, wanted: number): number {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (g.sample(dt, wanted)) changes++;
  return changes;
}

describe('ResolutionGovernor', () => {
  it('pri 60 FPS ne dira razlučivost', () => {
    const g = new ResolutionGovernor();
    expect(run(g, 2000, 1 / 60, 1.5)).toBe(0);
    expect(g.ratio(1.5)).toBe(1.5);
  });

  it('kratak zastoj ne smanjuje razlučivost', () => {
    const g = new ResolutionGovernor();
    run(g, 90, 0.05, 1.5);
    expect(run(g, 900, 1 / 60, 1.5)).toBe(0);
  });

  it('trajno sporo crtanje spušta razlučivost do 1 i ondje staje', () => {
    const g = new ResolutionGovernor();
    expect(run(g, 200, 0.03, 1.5)).toBe(1);
    expect(g.ratio(1.5)).toBeCloseTo(1.2);
    run(g, 2000, 0.03, 1.5);
    expect(g.ratio(1.5)).toBe(1);
    expect(run(g, 2000, 0.03, 1.5)).toBe(0);
    g.reset();
    expect(g.ratio(1.5)).toBe(1.5);
  });

  it('omjer 1 ili manji ostaje nepromijenjen', () => {
    const g = new ResolutionGovernor();
    expect(run(g, 2000, 0.05, 1)).toBe(0);
    expect(g.ratio(0.9)).toBe(0.9);
  });
});

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LOOPS, Loop, PLAYLISTS, computeMix, createMix, loopTau, pickPlaylist, volumeCurve, type MixInput } from './mix';

const still: MixInput = {
  speed: 0, groomed: 1, powder: 0, ice: 0, rock: 0, skid: 0, carve: 0, wedge: 0, tuck: 0, load: 1, mode: 'ski', airTime: 0,
  altitude: 1600, conditions: 'day', liftPhase: 'none', liftKind: null, liftDistance: 500, paused: false, menu: false,
};
const at = (p: Partial<MixInput>): ReturnType<typeof createMix> => computeMix({ ...still, ...p }, createMix());
const g = (p: Partial<MixInput>, l: Loop): number => at(p).gain[l] ?? NaN;

describe('miks podloge', () => {
  it('skijaš koji stoji ne čuje snijeg, samo planinu', () => {
    const m = at({});
    for (let i = 0; i <= Loop.Wedge; i++) expect(m.gain[i]).toBe(0);
    expect(m.gain[Loop.WindSoft]).toBeGreaterThan(0.2);
  });

  it('klizanje raste s brzinom u jačini, visini i svjetlini', () => {
    const slow = at({ speed: 3 });
    const fast = at({ speed: 20 });
    expect(fast.gain[Loop.Glide]).toBeGreaterThan(slow.gain[Loop.Glide] ?? 1);
    expect(fast.rate[Loop.Glide]).toBeGreaterThan(slow.rate[Loop.Glide] ?? 9);
    expect(fast.snowCutoff).toBeGreaterThan(slow.snowCutoff);
  });

  it('podloga bira svoj zvuk', () => {
    const turn = { speed: 14, skid: 0.8 };
    expect(g(turn, Loop.Skid)).toBeGreaterThan(0.5);
    expect(g(turn, Loop.Ice)).toBe(0);
    expect(g({ ...turn, ice: 1 }, Loop.Ice)).toBeGreaterThan(g({ ...turn, ice: 1 }, Loop.Skid));
    expect(g({ ...turn, powder: 1, groomed: 0 }, Loop.Powder)).toBeGreaterThan(g({ ...turn, powder: 1, groomed: 0 }, Loop.Skid));
  });

  it('rez na rubnicima nadglasa klizanje i jači je pod opterećenjem', () => {
    const c = { speed: 18, carve: 1 };
    expect(g(c, Loop.Carve)).toBeGreaterThan(g(c, Loop.Glide));
    expect(g({ ...c, load: 2 }, Loop.Carve)).toBeGreaterThan(g(c, Loop.Carve));
  });

  it('u zraku snijeg utihne, a zrak ojača', () => {
    const air = at({ speed: 15, mode: 'air', airTime: 0.8, load: 0, skid: 1 });
    for (let i = 0; i <= Loop.Wedge; i++) expect(air.gain[i]).toBe(0);
    expect(air.gain[Loop.WindStrong]).toBeGreaterThan(g({ speed: 15 }, Loop.WindStrong));
  });
});

describe('miks zraka i žičara', () => {
  it('jak vjetar raste s kvadratom brzine', () => {
    expect(g({ speed: 20 }, Loop.WindStrong) / g({ speed: 10 }, Loop.WindStrong)).toBeCloseTo(4, 1);
  });

  it('kabina gondole prigušuje vjetar i ima vlastiti šum', () => {
    const ride = { mode: 'lift' as const, liftPhase: 'riding' as const, conditions: 'snow' as const };
    const cabin = at({ ...ride, liftKind: 'gondola' });
    const chair = at({ ...ride, liftKind: 'chair' });
    expect(cabin.gain[Loop.Gondola]).toBe(1);
    expect(chair.gain[Loop.Gondola]).toBe(0);
    expect(cabin.gain[Loop.Storm]).toBeLessThan((chair.gain[Loop.Storm] ?? 0) * 0.3);
    expect(cabin.airCutoff).toBeLessThan(chair.airCutoff);
  });

  it('postaja se čuje samo izbliza', () => {
    expect(g({ liftDistance: 5 }, Loop.Station)).toBeGreaterThan(0.7);
    expect(g({ liftDistance: 60 }, Loop.Station)).toBe(0);
  });

  it('stanka utiša sve petlje, izbornik ostavlja tihu planinu', () => {
    expect(Math.max(...at({ paused: true, speed: 20, carve: 1 }).gain)).toBe(0);
    expect(g({ paused: true, menu: true }, Loop.WindSoft)).toBeGreaterThan(0);
  });

  it('jačine ostaju u rasponu za sve kombinacije', () => {
    const steps = [0, 0.5, 1];
    for (const mode of ['ski', 'air', 'fallen', 'lift'] as const) for (const speed of [0, 8, 45]) for (const a of steps) for (const b of steps) for (const load of [0, 1, 4]) {
      const m = at({ mode, speed, skid: a, carve: b, wedge: a, ice: b, powder: a, rock: b, load, airTime: 3, conditions: 'snow', liftDistance: 0, altitude: 1200 });
      for (let i = 0; i < LOOPS.length; i++) {
        expect(m.gain[i]).toBeGreaterThanOrEqual(0);
        expect(m.gain[i]).toBeLessThanOrEqual(1.5);
        expect(m.rate[i]).toBeGreaterThan(0.5);
        expect(m.rate[i]).toBeLessThan(1.6);
      }
    }
  });
});

describe('glazba i postavke', () => {
  it('bira popis prema mjestu', () => {
    expect(pickPlaylist('menu', 'night', 0)).toBe('menu');
    expect(pickPlaylist('race', 'night', 9)).toBe('race');
    expect(pickPlaylist('free', 'day', 0)).toBe('free');
    expect(pickPlaylist('free', 'day', 9)).toBe('night');
    expect(pickPlaylist('free', 'night', 0)).toBe('night');
    expect(pickPlaylist('none', 'day', 0)).toBeNull();
  });

  it('klizač glasnoće ima točne krajeve', () => {
    expect(volumeCurve(0)).toBe(0);
    expect(volumeCurve(1)).toBe(1);
    expect(volumeCurve(0.5)).toBeLessThan(0.5);
    expect(loopTau(Loop.Skid, true)).toBeLessThan(loopTau(Loop.WindStrong, true));
  });

  it('svaka petlja i skladba postoji u oba formata', () => {
    const dir = fileURLToPath(new URL('../../../shared/zvuk/', import.meta.url));
    const list = (JSON.parse(readFileSync(`${dir}zvukovi.json`, 'utf8')) as { zvukovi: Record<string, unknown> }).zvukovi;
    for (const n of [...LOOPS, ...Object.values(PLAYLISTS).flat()]) {
      expect(list).toHaveProperty(n);
      expect(existsSync(`${dir}${n}.ogg`) && existsSync(`${dir}pricuva/${n}.mp3`)).toBe(true);
    }
  });
});

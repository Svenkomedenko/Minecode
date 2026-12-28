import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Difficulty, GhostTrack, RaceEvent, SkierState } from '../shared/contracts';
import type { RaceData } from '../shared/mountain-types';
import { createSkier } from '../physics';
import { SHARED_DIR, testConfig as cfg } from '../physics/config.testing';
import { loadMountainNode } from '../world/node';
import { createAiDriver, createFreeSkierDriver, createRaceSession } from '.';
import { AutoSkier } from './autoskier';
import { CourseTracker } from './course';
import { playGhost } from './ghost';
import { polePositions } from './line';
import { buildField, medalFor } from './session';

const m = loadMountainNode();
const LEVELS: readonly Difficulty[] = ['easy', 'medium', 'hard'];

interface FieldRun { times: number[]; missed: number; falls: number }

const cache = new Map<string, FieldRun>();
function field(race: RaceData, level: Difficulty): FieldRun {
  const key = `${race.id}/${level}`;
  const known = cache.get(key);
  if (known) return known;
  const all = buildField(race, m, cfg, createSkier, level);
  const down = all.map(() => false);
  let falls = 0;
  for (let k = 0; k < 60 * 240 && all.some((o) => o.racer.time === null); k++) {
    all.forEach((o, i) => {
      o.update(1 / 60);
      const now = o.racer.state.mode === 'fallen';
      if (now && !down[i]) falls++;
      down[i] = now;
    });
  }
  const run = { times: all.map((o) => o.racer.time ?? Infinity), missed: all.reduce((n, o) => n + o.racer.missed, 0), falls };
  cache.set(key, run);
  return run;
}

const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('računalni natjecatelji', () => {
  for (const race of m.data.races) {
    it(`${race.id}: najjači završe bez propuštenih vrata i pada, a težine se razlikuju`, () => {
      const [easy, medium, hard] = LEVELS.map((l) => field(race, l));
      if (!easy || !medium || !hard) throw new Error('Nema polja');
      expect(hard.missed).toBe(0);
      expect(hard.falls).toBe(0);
      expect(medium.missed).toBeLessThanOrEqual(2);
      expect(Math.max(...easy.times)).toBeLessThan(200);
      expect(mean(hard.times)).toBeLessThan(mean(medium.times) - 2);
      expect(mean(medium.times)).toBeLessThan(mean(easy.times) - 5);
    }, 60000);
  }
});

describe('vremena medalja', () => {
  it('zlato je između srednjih i najjačih, a bronca dostižna početniku (obnova: tools/ugodi-voznju.sh)', () => {
    const file = `${SHARED_DIR}medalje.json`;
    if (process.env['GOLDEN'] === '1') {
      const out: Record<string, RaceData['medals']> = {};
      const half = (v: number): number => Math.round(v * 2) / 2;
      for (const race of m.data.races) {
        const [easy, medium, hard] = LEVELS.map((l) => field(race, l).times);
        if (!easy || !medium || !hard) continue;
        out[race.id] = {
          gold: half((mean(hard) + mean(medium)) / 2),
          silver: half(mean(medium) + 0.35 * (mean(easy) - mean(medium))),
          bronze: half(Math.max(...easy) * 1.1),
        };
      }
      writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
    }
    expect(existsSync(file)).toBe(true);
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, RaceData['medals']>;
    for (const race of m.data.races) {
      const t = saved[race.id];
      if (!t) throw new Error(`Nema medalja za ${race.id}`);
      expect(t.gold).toBeGreaterThan(mean(field(race, 'hard').times));
      expect(t.gold).toBeLessThan(mean(field(race, 'medium').times));
      expect(t.silver).toBeGreaterThan(t.gold + 1);
      expect(t.bronze).toBeGreaterThan(Math.max(...field(race, 'easy').times));
    }
  }, 60000);
});

const flat: RaceData = {
  id: 'proba', kind: 'giant', name: { hr: '', en: '' }, pisteId: '', start: { x: 0, y: 0, z: 0, heading: Math.PI },
  finish: { x: 0, y: 0, z: 100, heading: Math.PI, width: 10 },
  gates: [20, 40, 60, 80].map((z, i) => ({ x: 0, y: 0, z, heading: Math.PI, width: 6, color: i % 2 ? 'blue' : 'red', turn: i % 2 ? -1 : 1 })),
  splits: [1], medals: { gold: 10, silver: 12, bronze: 15 }, missPenalty: 5,
};

function track(points: [number, number][]): string[] {
  const log: string[] = [];
  const t = new CourseTracker(flat, { gate: (i, ok, time) => log.push(`${i}${ok ? '+' : '-'}${time.toFixed(2)}`), finish: (time) => log.push(`cilj${time.toFixed(2)}`) });
  t.place(0, 0);
  points.forEach(([x, z], i) => t.move(x, z, i + 1, 1));
  return log;
}

describe('prolazak kroz vrata', () => {
  it('unutarnja motka je na strani zavoja', () => {
    const g = flat.gates[0];
    if (!g) throw new Error('Nema vrata');
    // Niz planinu (+Z) desno je -X.
    expect(polePositions(g).ix).toBeCloseTo(-3);
    expect(polePositions(g).ox).toBeCloseTo(3);
  });

  it('vrijeme prolaska interpolira se unutar okvira', () => {
    expect(track([[0, 10], [0, 30], [0, 50], [0, 70], [0, 90], [0, 110]])).toEqual(['0+1.50', '1+2.50', '2+3.50', '3+4.50', 'cilj5.50']);
  });

  it('promašaj bilježi idući prolaz ili udaljenost, a unatrag se ne broji', () => {
    expect(track([[8, 19], [8, 25], [0, 38], [0, 41]])).toEqual(['0-3.00', '1+3.67']);
    expect(track([[8, 25], [8, 19], [0, 19], [0, 21]])).toEqual(['0+3.50']);
  });

  it('više vrata u jednom dugom okviru', () => {
    expect(track([[0, 65]])).toEqual(['0+0.31', '1+0.62', '2+0.92']);
  });
});

describe('utrka', () => {
  const race = m.data.races.find((r) => r.id === 'slalom') ?? m.data.races[0];
  if (!race) throw new Error('Nema utrka');

  function drive(dt: number, options: { ghost?: GhostTrack; best?: number } = {}) {
    const session = createRaceSession({
      mountain: m, race: race as RaceData, difficulty: 'medium', cfg, playerName: 'Vi', ghost: options.ghost ?? null, best: options.best ?? null, bestSplits: options.ghost ?? null,
    });
    const sim = createSkier(m, cfg);
    const st = (race as RaceData).start;
    sim.reset(st.x, st.z, st.heading);
    const me = new AutoSkier(sim, createAiDriver({ mountain: m, race: race as RaceData, cfg, skill: 0.9, seed: 5, laneX: st.x, laneZ: st.z }));
    const events: RaceEvent[] = [];
    for (let k = 0; k * dt < 200; k++) {
      if (session.snapshot.phase !== 'countdown') me.update(dt);
      session.update(dt, sim.state);
      events.push(...session.drainEvents());
      if (session.snapshot.phase === 'finished' || session.snapshot.phase === 'disqualified') break;
    }
    return { session, events };
  }

  it('odbrojavanje, vrata, prolazi, cilj, poredak, medalja i duh', () => {
    const { session, events } = drive(1 / 60);
    expect(events.filter((e) => e.type === 'beep').map((e) => e.type === 'beep' && e.final)).toEqual([false, false, false, true]);
    expect(events.filter((e) => e.type === 'gate' && e.ok)).toHaveLength(race.gates.length);
    expect(events.filter((e) => e.type === 'split')).toHaveLength(race.splits.length);
    const last = events.at(-1);
    if (last?.type !== 'finish') throw new Error('Nema cilja');
    const r = last.result;
    expect(r.standings).toHaveLength(5);
    expect(r.standings[r.rank - 1]?.player).toBe(true);
    expect(r.standings.map((s) => s.time)).toEqual([...r.standings.map((s) => s.time)].sort((a, b) => a - b));
    expect(r.record).toBe(true);
    const ghost = session.recordedGhost();
    if (!ghost) throw new Error('Nema duha');
    expect(ghost.samples.length / 6).toBeCloseTo(r.time * 10, -1);

    // Vožnja s istim duhom: razlike na prolazima su oko nule, a duh stoji na mjestu igrača.
    const again = drive(1 / 60, { ghost, best: r.time });
    const deltas = again.events.flatMap((e) => (e.type === 'split' && e.delta !== null ? [e.delta] : []));
    expect(deltas).toHaveLength(race.splits.length);
    for (const d of deltas) expect(Math.abs(d)).toBeLessThan(0.05);
    const g = again.session.snapshot.ghost; const p = again.session.snapshot.player.state;
    if (!g) throw new Error('Duh se ne prikazuje');
    expect(Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z)).toBeLessThan(1.5);
  }, 60000);

  it('protivnici imaju ista vremena bez obzira na učestalost okvira', () => {
    const times = (dt: number): (number | undefined)[] => {
      const last = drive(dt).events.at(-1);
      return last?.type === 'finish' ? last.result.standings.filter((s) => !s.player).map((s) => s.time) : [];
    };
    const a = times(1 / 60);
    times(1 / 72).forEach((t, i) => expect(t).toBeCloseTo(a[i] ?? 0, 1));
  }, 60000);

  it('medalje po vremenu', () => {
    expect([9, 11, 14, 16].map((t) => medalFor(t, flat.medals))).toEqual(['gold', 'silver', 'bronze', null]);
  });

  it('duh se interpolira', () => {
    const out = { pos: { x: 0, y: 0, z: 0 }, heading: 0, lean: 0, tuck: 0 };
    playGhost({ raceId: 'a', time: 1, samples: Float32Array.from([0, 0, 0, 3.1, 0, 0, 1, 2, 3, -3.1, 0.2, 1]) }, 0.05, out);
    expect(out.pos.z).toBeCloseTo(1.5);
    expect(Math.abs(out.heading)).toBeGreaterThan(3.1);
  });
});

describe('skijaši na stazama', () => {
  it('svaki stil odveze plavu stazu i ostane na njoj', () => {
    const tops: Record<string, number> = {};
    for (const style of ['beginner', 'child', 'parallel', 'carver'] as const) {
      const d = createFreeSkierDriver(m, cfg, 'smrekova', 1, style);
      d.respawn(0.35);
      let off = 0; let n = 0; let sum = 0; let falls = 0; let was = false; let wedge = 0;
      const s: SkierState = d.state;
      for (; n < 60 * 700 && !d.finished; n++) {
        d.update(1 / 60);
        if (s.surface.sdf < 0) off++;
        if (s.mode === 'fallen' && !was) falls++;
        was = s.mode === 'fallen';
        sum += s.speed; wedge += s.wedge;
      }
      expect(d.finished, style).toBe(true);
      expect(falls, style).toBeLessThanOrEqual(1);
      expect(off / n, style).toBeLessThan(0.05);
      expect(wedge / n > 0.2, style).toBe(style === 'beginner' || style === 'child');
      tops[style] = sum / n;
    }
    expect(tops['carver']).toBeGreaterThan((tops['parallel'] ?? 0) + 1);
    expect(tops['parallel']).toBeGreaterThan((tops['beginner'] ?? 0) + 1);
  }, 60000);
});

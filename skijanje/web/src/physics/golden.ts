import type { IMountain, SkiInput, SkierState } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { createSkier, SKI_STEP } from '.';
import { input } from './testing';

/**
 * Referentne vožnje za GDScript izvedbu. Izvođenje mora biti doslovno: u koraku k (t = k/120) vrijedi zadnji
 * odsječak ulaza kojemu je `t` <= k/120, zatim se zove update(1/120); uzorak se bilježi nakon svakih `every` sekundi.
 * Kad je `recover` istinit, prije koraka se zove recover().
 */
export interface GoldenSegment extends SkiInput { t: number; recover: boolean }

export interface GoldenScenario {
  name: string;
  start: { x: number; z: number; heading: number; speed: number };
  seconds: number;
  input: GoldenSegment[];
  /** t, x, y, z, vx, vy, vz, heading, lean, rub lijeve skije, prijeđeni put, način (0 ski, 1 let, 2 pad). */
  samples: number[][];
}

export interface GoldenFile { step: number; every: number; columns: string[]; scenarios: GoldenScenario[] }

const COLUMNS = ['t', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'heading', 'lean', 'edge', 'distance', 'mode'];
const EVERY = 0.5;

type Segment = Partial<SkiInput> & { t: number; recover?: boolean };
interface Plan { name: string; start: GoldenScenario['start']; seconds: number; input: Segment[] }

function spawn(m: IMountain, id: string, speed: number): GoldenScenario['start'] {
  const p = m.data.spawns.find((s) => s.id === id);
  if (!p) throw new Error(`Nema početnog mjesta ${id}`);
  return { x: p.x, z: p.z, heading: p.heading, speed };
}

function linked(period: number, count: number, patch: Partial<SkiInput>): Segment[] {
  return Array.from({ length: count }, (_, k) => ({ t: k === 0 ? 0 : period * (k - 0.5), steer: k % 2 === 0 ? 0.9 : -0.9, ...patch }));
}

function plans(m: IMountain): Plan[] {
  const kick = m.data.kickers[0];
  if (!kick) throw new Error('Planina nema skakaonice');
  const back = kick.length + 14;
  return [
    { name: 'cucanj', start: spawn(m, 'medvjeda', 6), seconds: 20, input: [{ t: 0 }, { t: 1, tuck: 1 }, { t: 10, tuck: 1, steer: 0.15 }, { t: 14, brake: 1 }] },
    { name: 'proklizani-zavoji', start: spawn(m, 'smrekova', 5), seconds: 25, input: linked(1.7, 15, {}) },
    { name: 'karving', start: spawn(m, 'orlov', 8), seconds: 25, input: linked(1.5, 17, { edge: 1 }) },
    {
      name: 'plug-i-hod', start: spawn(m, 'livada', 0), seconds: 30,
      input: [{ t: 0, pole: 1 }, { t: 5, wedge: 0.5 }, { t: 8, wedge: 0.7, steer: 0.6 }, { t: 11, wedge: 0.7, steer: -0.6 }, { t: 15, brake: 1, steer: 1 },
        { t: 19 }, { t: 20, steer: -1 }, { t: 21.5, pole: 1 }, { t: 27, wedge: 1 }],
    },
    {
      name: 'skakaonica', start: { x: kick.x + Math.sin(kick.heading) * back, z: kick.z + Math.cos(kick.heading) * back, heading: kick.heading, speed: 10 }, seconds: 20,
      input: [{ t: 0, jump: true }, { t: 1.9 }, { t: 5, steer: 1, edge: 0.6 }, { t: 6.5, jump: true }, { t: 7.3, steer: -1 }, { t: 9, brake: 0.4 }, { t: 12, brake: 1 }],
    },
    {
      name: 'prsic-i-pad', start: { ...spawn(m, 'zlijeb', 9), heading: spawn(m, 'zlijeb', 0).heading - 1.3 }, seconds: 30,
      input: [{ t: 0 }, { t: 12, recover: true }, { t: 13, steer: 1 }, { t: 14.2, pole: 1 }, { t: 18, steer: -1, edge: 0.6 }, { t: 19.5, steer: 0.6, recover: true }, { t: 22, tuck: 1 }, { t: 26, steer: 0.5, edge: 0.3, foreAft: 0.5 }],
    },
  ];
}

const MODES: Readonly<Record<SkierState['mode'], number>> = { ski: 0, air: 1, fallen: 2, lift: 3 };

/** Zbrajanje s 0 pretvara -0 u 0, jer JSON predznak nule ne čuva. */
function round(v: number): number { return Math.round(v * 1e5) / 1e5 + 0; }

export function replay(m: IMountain, cfg: PhysicsConfig, start: GoldenScenario['start'], seconds: number, segments: readonly GoldenSegment[]): number[][] {
  const sim = createSkier(m, cfg);
  sim.reset(start.x, start.z, start.heading, start.speed);
  const s = sim.state;
  const out: number[][] = [];
  const stride = Math.round(EVERY / SKI_STEP);
  let at = 0;
  for (let k = 0; k < Math.round(seconds / SKI_STEP); k++) {
    while (at + 1 < segments.length && (segments[at + 1]?.t ?? Infinity) <= k * SKI_STEP + 1e-9) at++;
    const seg = segments[at];
    if (!seg) break;
    if (seg.recover) sim.recover();
    sim.update(SKI_STEP, seg);
    if ((k + 1) % stride === 0) {
      out.push([(k + 1) * SKI_STEP, s.pos.x, s.pos.y, s.pos.z, s.vel.x, s.vel.y, s.vel.z, s.heading, s.lean, s.left.edge, s.distance, MODES[s.mode]].map(round));
    }
  }
  return out;
}

export function buildGolden(m: IMountain, cfg: PhysicsConfig): GoldenFile {
  const scenarios = plans(m).map((p): GoldenScenario => {
    const start = { x: round(p.start.x), z: round(p.start.z), heading: round(p.start.heading), speed: p.start.speed };
    const segments = p.input.map((q): GoldenSegment => ({ ...input(q), t: round(q.t), recover: q.recover ?? false }));
    return { name: p.name, start, seconds: p.seconds, input: segments, samples: replay(m, cfg, start, p.seconds, segments) };
  });
  return { step: SKI_STEP, every: EVERY, columns: COLUMNS, scenarios };
}

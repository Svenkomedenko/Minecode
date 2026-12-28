import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createSkier, SKI_STEP } from '.';
import type { IMountain, ISkierSim, Obstacle, SkiInput, SkierState } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { fakeMountain, input, plane } from './testing';

const cfg = JSON.parse(readFileSync(fileURLToPath(new URL('../../../shared/fizika.json', import.meta.url)), 'utf8')) as PhysicsConfig;
const DOWN = Math.PI;
const ACROSS = Math.PI / 2;
const ICE = { ice: 1 };
const POWDER = { groomed: 0, powder: 1 };
const key = (name: string): number => cfg[name] ?? NaN;

type Script = (t: number, s: SkierState) => Partial<SkiInput>;

function run(sim: ISkierSim, seconds: number, script: Script = () => ({}), each?: (s: SkierState, t: number) => void): SkierState {
  const steps = Math.round(seconds * 120);
  for (let i = 0; i < steps; i++) {
    sim.update(SKI_STEP, input(script(i * SKI_STEP, sim.state)));
    each?.(sim.state, (i + 1) * SKI_STEP);
  }
  return sim.state;
}

function start(m: IMountain, speed: number, heading = DOWN, z = -1400): ISkierSim {
  const sim = createSkier(m, cfg);
  sim.reset(0, z, heading, speed);
  return sim;
}

const kmh = (s: SkierState): number => s.speed * 3.6;

describe('brzina ravno niz padinu', () => {
  it('15° uspravno 70 do 90 km/h, u čučnju 100 do 125 km/h', () => {
    expect(kmh(run(start(plane(15), 10), 50))).toBeGreaterThan(70);
    expect(kmh(run(start(plane(15), 10), 50))).toBeLessThan(90);
    const tuck = kmh(run(start(plane(15), 20), 60, () => ({ tuck: 1 })));
    expect(tuck).toBeGreaterThan(100);
    expect(tuck).toBeLessThan(125);
  });

  it('7° uspravno 35 do 55 km/h', () => {
    const v = kmh(run(start(plane(7), 5), 90));
    expect(v).toBeGreaterThan(35);
    expect(v).toBeLessThan(55);
  });

  it('pršić je sporiji, a led brži od uređene staze', () => {
    const groomed = run(start(plane(12), 5), 20).speed;
    expect(run(start(plane(12, POWDER), 5), 20).speed).toBeLessThan(groomed * 0.8);
    expect(run(start(plane(12, ICE), 5), 20).speed).toBeGreaterThan(groomed);
  });

  it('brzina nikad ne prelazi gornju granicu', () => {
    expect(run(start(plane(40), 40), 20, () => ({ tuck: 1 })).speed).toBeLessThanOrEqual(key('maxSpeed') + 1e-6);
  });
});

function stoppingDistance(m: IMountain, script: Script): number {
  const sim = start(m, 15);
  const s = run(sim, 25, script);
  expect(s.speed).toBeLessThan(0.05);
  expect(s.mode).toBe('ski');
  return s.distance;
}

describe('kočenje', () => {
  it('hokejsko zaustavljanje s 15 m/s na 12° traje 12 do 25 m, na ledu znatno dulje', () => {
    const groomed = stoppingDistance(plane(12), () => ({ brake: 1 }));
    expect(groomed).toBeGreaterThan(12);
    expect(groomed).toBeLessThan(25);
    expect(stoppingDistance(plane(12, ICE), () => ({ brake: 1 }))).toBeGreaterThan(groomed * 1.5);
  });

  it('plug na 12° drži brzinu do 4 m/s i može zaustaviti', () => {
    const s = run(start(plane(12), 6), 6, () => ({ wedge: 1 }));
    expect(s.speed).toBeLessThan(4);
    expect(run(start(plane(12), 3), 10, () => ({ wedge: 1 })).speed).toBeLessThan(0.05);
  });

  it('plug se može dozirati: slabiji klin znači veću brzinu', () => {
    const weak = run(start(plane(12), 4), 15, () => ({ wedge: 0.35 })).speed;
    const strong = run(start(plane(12), 4), 15, () => ({ wedge: 0.55 })).speed;
    expect(weak).toBeGreaterThan(strong + 1);
  });
});

/** Srednji polumjer putanje i srednji kut rubljenja u ustaljenom dijelu zavoja (na ravnom, da teža ne smeta). */
function carveTurn(steer: number, speed: number): { radius: number; edge: number; slip: number } {
  const sim = start(plane(0.01), speed, 0, 0);
  run(sim, 0.9, () => ({ steer, edge: 1 }));
  let angle = 0; let edge = 0; let slip = 0; let n = 0;
  const d0 = sim.state.distance;
  let last = Math.atan2(sim.state.vel.x, sim.state.vel.z);
  run(sim, 0.8, () => ({ steer, edge: 1 }), (s) => {
    const a = Math.atan2(s.vel.x, s.vel.z);
    let d = a - last;
    if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
    angle += Math.abs(d); last = a; edge += Math.abs(s.left.edge); slip += s.slip; n++;
  });
  return { radius: (sim.state.distance - d0) / angle, edge: edge / n, slip: slip / n };
}

describe('zavoj', () => {
  it('rezani zavoj slijedi R = R_sc·cos θ unutar 10 %', () => {
    for (const [steer, speed] of [[0.6, 7.5], [0.7, 8], [0.8, 9], [1, 10]] as const) {
      const t = carveTurn(steer, speed);
      const ideal = key('sidecutRadius') * Math.cos(t.edge);
      expect(Math.abs(t.radius - ideal) / ideal, `skretanje ${steer}: R=${t.radius.toFixed(2)}, idealno ${ideal.toFixed(2)}`).toBeLessThan(0.1);
      expect(t.slip).toBeLessThan(0.15);
    }
  });

  it('jači nagib rubnika daje uži zavoj', () => {
    expect(carveTurn(1, 10).edge).toBeGreaterThan(carveTurn(0.6, 10).edge);
    expect(carveTurn(1, 10).radius).toBeLessThan(carveTurn(0.6, 10).radius);
  });

  const linked = (edge: number): Script => (t) => ({ steer: Math.floor(t / 1.6 + 0.5) % 2 === 0 ? 1 : -1, edge });

  it('karving gubi mnogo manje energije od proklizavanja', () => {
    const loss = (edge: number): number => {
      const sim = start(plane(0.01), 14, 0, 0);
      run(sim, 3.2, (t) => ({ steer: t < 1.6 ? 1 : -1, edge }));
      const straight = start(plane(0.01), 14, 0, 0);
      run(straight, 3.2);
      return straight.state.speed ** 2 - sim.state.speed ** 2;
    };
    expect(loss(1)).toBeLessThan(loss(0) * 0.6);
  });

  it('povezani zavoji idu niz padinu umjerenom brzinom i bez pada', () => {
    let slip = 0; let n = 0;
    const s = run(start(plane(15), 8), 25, linked(0), (q) => { slip += q.slip; n++; expect(q.mode).toBe('ski'); });
    expect(s.speed).toBeGreaterThan(5);
    expect(s.speed).toBeLessThan(15);
    expect(slip / n).toBeLessThan(0.35);
    expect(s.pos.z).toBeGreaterThan(-1300);
  });

  it('skretanje udesno okreće udesno', () => {
    const s = run(start(plane(10), 8, 0, 1000), 0.8, () => ({ steer: 1 }));
    expect(s.heading).toBeLessThan(-0.2);
    expect(s.pos.x).toBeGreaterThan(0);
    expect(s.lean).toBeGreaterThan(0.1);
    expect(s.left.edge).toBeGreaterThan(0.1);
    expect(s.left.load).toBeGreaterThan(s.right.load);
  });

  it('držani zavoj završi zaustavljanjem i skijaš ostane stajati', () => {
    for (const edge of [0, 1]) {
      for (const speed of [6, 10, 14]) {
        const sim = start(plane(12), speed);
        run(sim, 14, () => ({ steer: 1, edge }));
        expect(sim.state.speed).toBeLessThan(0.05);
        const x = sim.state.pos.x; const heading = sim.state.heading;
        run(sim, 5, () => ({ steer: 1, edge }));
        expect(sim.state.pos.x).toBeCloseTo(x, 6);
        expect(sim.state.heading).toBeCloseTo(heading, 3);
      }
    }
  });

  it('prijelaz s ruba na rub traje 0,25 do 0,6 s i ide kroz ravnu skiju', () => {
    const sim = start(plane(8), 11);
    run(sim, 1.2, () => ({ steer: 1, edge: 1 }));
    const from = sim.state.left.edge;
    let done = 0; let flat = false;
    run(sim, 1, () => ({ steer: -1, edge: 1 }), (s, t) => {
      if (Math.abs(s.left.edge) < 0.05) flat = true;
      if (done === 0 && s.left.edge < -from * 0.75) done = t;
    });
    expect(flat).toBe(true);
    expect(done).toBeGreaterThan(0.25);
    expect(done).toBeLessThan(0.65);
  });

  it('led proklizava više, a pršić daje šire zavoje', () => {
    const slide = (m: IMountain): number => {
      let sum = 0;
      run(start(m, 14), 1.6, () => ({ steer: 1, edge: 1 }), (s) => { sum += s.slip; });
      return sum;
    };
    expect(slide(plane(12, ICE))).toBeGreaterThan(slide(plane(12)) * 1.3);
    const radius = (m: IMountain): number => {
      const s = run(start(m, 14), 1.4, () => ({ steer: 1, edge: 1 }));
      return s.distance / (Math.PI - s.heading);
    };
    expect(radius(plane(12, POWDER))).toBeGreaterThan(radius(plane(12)) * 1.12);
  });

  it('tijelo se nikad ne nagne više od granice', () => {
    run(start(plane(20), 25), 8, linked(1), (s) => expect(Math.abs(s.lean)).toBeLessThanOrEqual(key('leanMax') + 1e-9));
  });
});

describe('mirovanje i kretanje s mjesta', () => {
  it('stoji poprijeko na padini do 30° bez puzanja', () => {
    for (const slope of [5, 15, 30]) {
      for (const heading of [ACROSS, -ACROSS]) {
        const sim = start(plane(slope), 0, heading);
        run(sim, 10);
        expect(sim.state.distance).toBe(0);
      }
    }
  });

  it('s mjesta se skretanjem okrene niz padinu i krene', () => {
    const sim = start(plane(12), 0, ACROSS);
    const s = run(sim, 4, (_t, q) => ({ steer: Math.abs(q.heading) > 2.7 ? 0 : -1 }));
    expect(s.speed).toBeGreaterThan(1.5);
  });

  it('odguravanje na ravnom ubrzava do oko 6 m/s i broji zamahe', () => {
    const sim = start(plane(0.01), 0, 0, 0);
    let strokes = 0; let last = 0; let top = 0;
    run(sim, 16, () => ({ pole: 1 }), (s) => {
      if (s.polePhase > 0 && last === 0) strokes++;
      last = s.polePhase; top = Math.max(top, s.speed);
    });
    expect(top).toBeGreaterThan(3);
    expect(top).toBeLessThan(6.3);
    expect(strokes).toBeGreaterThanOrEqual(1);
  });

  it('odguravanjem se može lagano uzbrdo', () => {
    expect(run(start(plane(4), 0, 0, 0), 12, () => ({ pole: 1 })).pos.z).toBeLessThan(-6);
  });
});

describe('skok, let i doskok', () => {
  it('skok s mjesta diže skijaša 0,4 do 0,6 m', () => {
    const sim = start(plane(0.01), 6, 0, 0);
    let top = 0;
    run(sim, 2.5, (t) => ({ jump: t < 0.8 }), (s) => { top = Math.max(top, s.pos.y - 2000); });
    expect(top).toBeGreaterThan(0.4);
    expect(top).toBeLessThan(0.6);
    expect(sim.state.mode).toBe('ski');
  });

  it('preko oštrog prijeloma poleti, a preko blagog ne', () => {
    const roll = (r: number): number => {
      const m = fakeMountain({ height: (_x, z) => 1000 - (z > 0 ? r - Math.sqrt(Math.max(0, r * r - Math.min(z, r * 0.5) ** 2)) + 0.577 * Math.max(0, z - r * 0.5) : 0) });
      const sim = start(m, 14, DOWN, -20);
      let air = 0;
      run(sim, 6, () => ({}), (s) => { air = Math.max(air, s.airTime); });
      return air;
    };
    expect(roll(14)).toBeGreaterThan(0.3);
    expect(roll(90)).toBe(0);
  });

  it('visok pad na ravno ruši, manji ne', () => {
    const drop = (h: number): SkierState => {
      const m = fakeMountain({ height: (_x, z) => (z < 0 ? 500 + h : 500) });
      const sim = start(m, 8, DOWN, -8);
      return run(sim, 3);
    };
    expect(drop(1.2).mode).toBe('ski');
    expect(drop(5).fallReason).toBe('landing');
  });

  it('javlja brzinu udarca samo pri doskoku', () => {
    const m = fakeMountain({ height: (_x, z) => (z < 0 ? 501.2 : 500) });
    let hits = 0;
    run(start(m, 8, DOWN, -8), 3, () => ({}), (s) => { if (s.landing > 1.2) hits++; });
    expect(hits).toBe(1);
  });
});

describe('sudari i pad', () => {
  const tree: Obstacle = { x: 0, y: 0, z: -1380, radius: 0.4, height: 3000, kind: 'tree' };
  const forest = (o: Obstacle[]): IMountain => fakeMountain({ height: (_x, z) => 2000 - 0.2 * z, obstacles: o });

  it('brz udarac u stablo ruši, klizi i nakon ustajanja je slobodan', () => {
    const sim = start(forest([tree]), 10);
    run(sim, 2.2);
    expect(sim.state.mode).toBe('fallen');
    expect(sim.state.fallReason).toBe('tree');
    run(sim, 2.5);
    sim.recover();
    const s = sim.state;
    expect(s.mode).toBe('ski');
    expect(s.speed).toBe(0);
    expect(Math.hypot(s.pos.x - tree.x, s.pos.z - tree.z)).toBeGreaterThan(1);
    expect(Math.abs(Math.sin(s.heading))).toBeGreaterThan(0.99);
  });

  it('prerani zahtjev za ustajanje čeka standUpDelay', () => {
    const sim = start(forest([tree]), 10);
    run(sim, 2.05, () => ({}), (s) => { if (s.mode === 'fallen') sim.recover(); });
    run(sim, 1.6);
    expect(sim.state.mode).toBe('ski');
  });

  it('spor dodir ne ruši i ne prolazi kroz stablo', () => {
    const sim = start(fakeMountain({ height: () => 100, obstacles: [{ ...tree, z: -1397 }] }), 2.5);
    const s = run(sim, 4);
    expect(s.mode).toBe('ski');
    expect(s.pos.z).toBeLessThan(-1397);
  });

  it('mreža zaustavlja i ne propušta', () => {
    const m = fakeMountain({ height: (_x, z) => 2000 - 0.25 * z, nets: [{ kind: 'B', points: [[-20, 0, -1370], [20, 0, -1370]] }] });
    const s = run(start(m, 25), 6);
    expect(s.fallReason).toBe('net');
    expect(s.pos.z).toBeLessThan(-1370);
  });
});

describe('postojanost', () => {
  it('isti ulaz daje isti trag neovisno o podjeli vremena', () => {
    const m = fakeMountain({ height: (x, z) => 2000 - 0.22 * z + 1.5 * Math.sin(x / 11) * Math.sin(z / 17) });
    const drive = (parts: number[]): SkierState => {
      const sim = start(m, 8);
      for (let k = 0; k < 150; k++) {
        const i = input({ steer: Math.sin(k * 0.7), edge: k % 7 < 4 ? 1 : 0, jump: k % 40 < 5, tuck: k % 11 === 0 ? 1 : 0 });
        for (const p of parts) sim.update(p, i);
      }
      return sim.state;
    };
    const a = drive([0.1]);
    for (const b of [drive([0.05, 0.05]), drive([1 / 60, 1 / 60, 1 / 60, 1 / 60, 1 / 60, 1 / 60]), drive([0.013, 0.031, 0.056]), drive([0.033, 0.067])]) {
      expect(b.pos.x).toBeCloseTo(a.pos.x, 9);
      expect(b.pos.z).toBeCloseTo(a.pos.z, 9);
      expect(b.heading).toBeCloseTo(a.heading, 9);
      expect(b.speed).toBeCloseTo(a.speed, 9);
    }
  });

  it('neispravan ulaz ne kvari stanje', () => {
    const s = run(start(plane(12), 6), 1, () => ({ steer: NaN, edge: Infinity, pole: -3, foreAft: NaN }));
    expect(Number.isFinite(s.pos.x + s.pos.y + s.pos.z + s.speed + s.heading)).toBe(true);
  });

  it('lift preuzima i vraća skijaša', () => {
    const sim = start(plane(8), 5);
    sim.attach({ x: 10, y: 2100, z: -1300 }, 1);
    run(sim, 1);
    expect(sim.state.mode).toBe('lift');
    expect(sim.state.pos.y).toBe(2100);
    sim.release(2);
    expect(sim.state.mode).toBe('ski');
    expect(sim.state.speed).toBeCloseTo(2, 5);
    expect(sim.state.pos.y).toBeCloseTo(2000 + 1300 * Math.tan(8 * Math.PI / 180), 6);
  });
});

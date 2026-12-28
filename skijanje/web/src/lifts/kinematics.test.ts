import { describe, expect, it } from 'vitest';
import type { LiftPhase, Vec3 } from '../shared/contracts';
import type { LiftKind } from '../shared/mountain-types';
import { loadMountainNode } from '../world/node';
import { angleDelta, defaultGeometry, LiftLine, newCarrierPose, RideController, wrap } from './kinematics';

const DT = 1 / 60;
const KINDS: LiftKind[] = ['chair', 'gondola', 'tbar'];
const mountain = loadMountainNode();
const snow = (x: number, z: number): number => mountain.height(x, z);

function setup(kind: LiftKind): { line: LiftLine; ride: RideController } {
  const data = mountain.data.lifts.find((l) => l.kind === kind);
  if (!data) throw new Error(`Planina nema lift vrste ${kind}.`);
  const line = new LiftLine(data, defaultGeometry(kind), 3);
  return { line, ride: new RideController(snow) };
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function start(line: LiftLine, ride: RideController, dx = 1, dz = 6, heading = 0.4, speed = 2): void {
  const q = line.data.queue;
  const pos = { x: q.x + dx, y: snow(q.x + dx, q.z + dz), z: q.z + dz };
  expect(ride.begin(line, pos, heading, speed)).toBe(true);
}

describe.each(KINDS)('lift %s', (kind) => {
  it('vozi od reda do izlaza bez skokova i nikad ispod snijega', () => {
    const { line, ride } = setup(kind);
    for (const [offset, dx, dz, heading, speed] of [[0, 1, 6, 0.4, 2], [3.3, -2, 9, Math.PI, 0], [7.9, 4, 3, -1.2, 5]] as const) {
      line.update(offset);
      start(line, ride, dx, dz, heading, speed);
      const prev = { ...ride.ride.feet };
      const prevEye = { ...ride.ride.eye };
      let prevHeading = ride.ride.heading;
      const phases: LiftPhase[] = [];
      let time = 0;
      let progress = 0;
      let riding = 0;
      let maxStep = 0;
      let maxTurn = 0;
      while (ride.active && time < 2000) {
        line.update(DT);
        ride.update(DT);
        time += DT;
        const r = ride.ride;
        maxStep = Math.max(maxStep, dist(prev, r.feet), dist(prevEye, r.eye));
        maxTurn = Math.max(maxTurn, Math.abs(angleDelta(prevHeading, r.heading)) / DT);
        Object.assign(prev, r.feet);
        Object.assign(prevEye, r.eye);
        prevHeading = r.heading;
        expect(r.feet.y).toBeGreaterThanOrEqual(snow(r.feet.x, r.feet.z) - 1e-6);
        expect(r.eye.y - r.feet.y).toBeGreaterThan(1.1);
        if (r.phase === 'riding') riding += DT;
        if (r.phase !== phases[phases.length - 1]) phases.push(r.phase);
        if (r.phase !== 'none') {
          expect(r.progress).toBeGreaterThanOrEqual(progress - 1e-9);
          progress = r.progress;
          expect(r.remaining).toBeGreaterThanOrEqual(0);
        }
      }
      expect(phases).toEqual(['queue', 'boarding', 'riding', 'unloading', 'none']);
      expect(maxStep).toBeLessThan(0.35);
      expect(maxTurn).toBeLessThan(4);
      expect(Math.abs(riding - line.unloadTime)).toBeLessThan(12);
      const exit = ride.takeExit();
      const e = line.data.exit;
      expect(exit).not.toBeNull();
      if (exit) {
        expect(Math.hypot(exit.pos.x - e.x, exit.pos.z - e.z)).toBeLessThan(0.05);
        expect(exit.pos.y).toBeCloseTo(snow(e.x, e.z), 5);
        expect(Math.abs(angleDelta(exit.heading, e.heading))).toBeLessThan(0.35);
        expect(exit.speed).toBeGreaterThan(1.9);
        expect(exit.speed).toBeLessThan(3.1);
      }
      expect(ride.takeExit()).toBeNull();
    }
  });

  it('nosači drže razmak i u postaji i na užetu', () => {
    const { line } = setup(kind);
    const a = newCarrierPose();
    const b = newCarrierPose();
    // Uz mali kotač vučnice najbliži je nosač na suprotnoj strani užeta.
    const min = kind === 'tbar' ? line.data.bullwheelRadius * 2 - 0.05 : 3;
    let closest = Infinity;
    for (let k = 0; k < line.headway / 0.25; k++) {
      line.update(0.25);
      for (let i = 0; i < line.count; i++) {
        line.carrier(i, a);
        line.carrier((i + 1) % line.count, b);
        closest = Math.min(closest, dist(a, b));
      }
    }
    expect(closest).toBeGreaterThan(min);
  });

  it('brzina odgovara podacima, a krug se zatvara', () => {
    const { line } = setup(kind);
    let top = 0;
    let slow = Infinity;
    for (let t = 0; t < line.period; t += 0.05) {
      const v = (wrap(line.positionAt(t + 0.05) - line.positionAt(t), line.length)) / 0.05;
      top = Math.max(top, v);
      slow = Math.min(slow, v);
    }
    expect(top).toBeCloseTo(line.data.lineSpeed, 1);
    expect(slow).toBeCloseTo(line.stationSpeed, 1);
    expect(line.positionAt(line.timeAt(123))).toBeCloseTo(123, 1);
    expect(line.count * line.headway).toBeCloseTo(line.period, 6);
  });

  it('preskakanje i odustajanje rade u svakoj fazi', () => {
    const wanted: LiftPhase[] = ['queue', 'boarding', 'riding', 'unloading'];
    for (const phase of wanted) for (const delay of [0, 0.4, 1.5]) for (const action of ['skip', 'cancel'] as const) {
      const { line, ride } = setup(kind);
      start(line, ride);
      let time = 0;
      while (ride.ride.phase !== phase && time < 1500) { line.update(DT); ride.update(DT); time += DT; }
      expect(ride.ride.phase).toBe(phase);
      for (let t = 0; t < delay && ride.active; t += DT) { line.update(DT); ride.update(DT); }
      const e = line.data.exit;
      ride[action]();
      expect(ride.active).toBe(false);
      expect(ride.ride.phase).toBe('none');
      const { feet } = ride.ride;
      expect(feet.y).toBeCloseTo(snow(feet.x, feet.z), 6);
      const out = ride.takeExit();
      if (action === 'cancel') expect(out).toBeNull();
      else {
        expect(out).not.toBeNull();
        expect(Math.hypot(feet.x - e.x, feet.z - e.z)).toBeLessThan(0.05);
      }
      expect(ride.takeExit()).toBeNull();
      start(line, ride);
      expect(ride.active).toBe(true);
    }
  });

  it('30 minuta neprekidnog rada: nema zastoja ni pri neravnomjernom koraku', () => {
    const { line, ride } = setup(kind);
    let rides = 0;
    let idle = 0;
    let seed = 1;
    for (let t = 0; t < 1800;) {
      seed = (seed * 16807) % 2147483647;
      const dt = 1 / 120 + (seed / 2147483647) * 0.06;
      t += dt;
      line.update(dt);
      ride.update(dt);
      if (ride.active) { idle = 0; continue; }
      if (ride.takeExit()) rides++;
      idle += dt;
      if (idle > 1) start(line, ride, (seed % 7) - 3, (seed % 5) + 2, seed % 6, seed % 6);
    }
    const expected = Math.floor(1800 / (line.unloadTime + 60));
    expect(rides).toBeGreaterThanOrEqual(expected);
    expect(Number.isFinite(ride.ride.feet.x + line.time)).toBe(true);
  });
});

it('put igrača siječe zidove postaje gondole samo kroz otvor za putnike', () => {
  const { line, ride } = setup('gondola');
  const { data } = line;
  start(line, ride, 0.5, 0.5, data.queue.heading, 0);
  const local = { x: 0, z: 0 };
  let px = NaN;
  let pz = NaN;
  let crossings = 0;
  for (let t = 0; ride.active && t < 2000; t += DT) {
    line.update(DT);
    ride.update(DT);
    const top = ride.ride.progress > 0.5;
    const st = top ? data.topStation : data.bottomStation;
    const { feet, phase } = ride.ride;
    const c = Math.cos(st.heading);
    const n = Math.sin(st.heading);
    local.x = (feet.x - st.x) * c - (feet.z - st.z) * n;
    // Gornja je postaja zrcaljena donja, pa se obje svode na isti tlocrt.
    local.z = ((feet.x - st.x) * n + (feet.z - st.z) * c) * (top ? -1 : 1);
    if (phase !== 'riding' && phase !== 'none') {
      if (Math.abs(local.x) > 6.7 && Math.abs(local.x) < 7.3) {
        crossings++;
        expect(local.z).toBeGreaterThan(-2.2);
        expect(local.z).toBeLessThan(0.1);
      }
      if (Math.abs(local.x) < 7) expect((pz - 6.6) * (local.z - 6.6) < 0 && Math.abs(px) < 7).toBe(false);
    }
    px = local.x;
    pz = local.z;
  }
  expect(crossings).toBeGreaterThan(0);
});

it('računalni putnici su jednaki za isto sjeme', () => {
  const a = setup('chair').line;
  const b = setup('chair').line;
  let occupied = 0;
  for (let i = 0; i < a.count; i++) {
    expect(a.npcSeats(i, 4)).toBe(b.npcSeats(i, 4));
    if (a.npcSeats(i, 4)) occupied++;
  }
  expect(occupied).toBeGreaterThan(a.count * 0.25);
  expect(occupied).toBeLessThan(a.count * 0.9);
});

import { describe, expect, it } from 'vitest';
import { loadMountainNode } from '../world/node';
import type { Obstacle, Vec3 } from '../shared/contracts';
import { createSkier } from '.';
import { testConfig as cfg } from './config.testing';
import { input } from './testing';

const m = loadMountainNode();

function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('prava planina', () => {
  it('10 minuta nasumičnog ulaza: bez NaN, prodiranja u teren i zaglavljivanja', () => {
    const rnd = mulberry(Number(process.env['SOAK_SEED'] ?? 20261227));
    const sim = createSkier(m, cfg);
    const s = sim.state;
    const i = input({});
    const near: Obstacle[] = [];
    let deepest = 0; let inside = 0; let stuck = 0; let falls = 0; let was = false; let air = 0;
    let change = 0; let life = 0; let still = 0; let escape = 0; let from = 0; let down = 0;
    const spawn = (): void => {
      const p = m.data.spawns[Math.floor(rnd() * m.data.spawns.length)];
      if (p) sim.reset(p.x + rnd() * 6 - 3, p.z + rnd() * 6 - 3, p.heading + rnd() - 0.5, rnd() * 12);
      life = 0; still = 0; escape = 0;
    };
    spawn();
    for (let k = 0; k < 600 * 60; k++) {
      life += 1 / 60;
      change -= 1 / 60;
      if (escape > 0) {
        // Igrač koji želi dalje: okrene se niz padinu i odgura.
        i.edge = 0; i.wedge = 0; i.brake = 0; i.tuck = 0; i.jump = false;
        const off = Math.atan2(Math.sin(down - s.heading), Math.cos(down - s.heading));
        i.steer = Math.abs(off) < 0.2 || escape % 1 < 0.1 ? 0 : off > 0 ? -1 : 1;
        i.pole = Math.abs(off) < 0.7 ? 1 : 0;
        escape -= 1 / 60;
        if (escape <= 0 && s.distance - from < 4) stuck++;
      } else if (change <= 0) {
        change = 0.3 + rnd() * 2;
        i.steer = rnd() < 0.3 ? 0 : rnd() * 2 - 1; i.edge = rnd() < 0.5 ? rnd() : 0; i.wedge = rnd() < 0.12 ? rnd() : 0;
        i.brake = rnd() < 0.08 ? 1 : 0; i.tuck = rnd() < 0.3 ? 1 : 0; i.pole = rnd() < 0.2 ? 1 : 0; i.jump = rnd() < 0.25;
      }
      sim.update(1 / 60, i);
      if (s.mode === 'fallen') { if (!was) falls++; sim.recover(); }
      was = s.mode === 'fallen';
      if (s.mode === 'air') air += 1 / 60;
      still = s.mode === 'ski' && s.speed < 0.2 && escape <= 0 ? still + 1 / 60 : 0;
      if (still > 2) { escape = 10; from = s.distance; still = 0; down = Math.atan2(-s.normal.x, -s.normal.z); }
      const all = s.pos.x + s.pos.y + s.pos.z + s.vel.x + s.vel.y + s.vel.z + s.heading + s.lean + s.load + s.left.pos.y + s.right.edge + s.pitch;
      if (!Number.isFinite(all)) throw new Error(`NaN u ${k}`);
      deepest = Math.max(deepest, m.height(s.pos.x, s.pos.z) - s.pos.y);
      const n = m.obstacles(s.pos.x, s.pos.z, 0.05, near);
      for (let q = 0; q < n; q++) { const o = near[q]; if (o && s.pos.y < o.y + o.height) inside++; }
      expect(s.speed).toBeLessThanOrEqual((cfg['maxSpeed'] ?? 0) + 1e-6);
      const b = m.data.bounds;
      if (life > 75 || s.pos.x < b.minX || s.pos.x > b.maxX || s.pos.z < b.minZ || s.pos.z > b.maxZ) spawn();
    }
    expect(deepest).toBeLessThan(0.02);
    expect(inside).toBe(0);
    expect(stuck).toBe(0);
    expect(falls).toBeGreaterThan(0);
    expect(air).toBeGreaterThan(1);
  });

  it('sa svakog mjesta slobodne vožnje može se krenuti bez prepreke', () => {
    const n: Vec3 = { x: 0, y: 1, z: 0 };
    for (const p of m.data.spawns) {
      m.normal(p.x, p.z, n);
      const sim = createSkier(m, cfg);
      sim.reset(p.x, p.z, p.heading);
      for (let k = 0; k < 6 * 60; k++) sim.update(1 / 60, input({ pole: 1 }));
      expect(sim.state.mode, p.id).toBe('ski');
      expect(sim.state.distance, p.id).toBeGreaterThan(8);
    }
  });

  it('skakaonice daju pravi let i siguran doskok pri umjerenoj brzini', () => {
    for (const k of m.data.kickers) {
      const sim = createSkier(m, cfg);
      const back = k.length + 6;
      sim.reset(k.x + Math.sin(k.heading) * back, k.z + Math.cos(k.heading) * back, k.heading, 11);
      let air = 0;
      for (let q = 0; q < 5 * 60; q++) { sim.update(1 / 60, input({})); air = Math.max(air, sim.state.airTime); expect(sim.state.mode).not.toBe('fallen'); }
      expect(air).toBeGreaterThan(0.3);
    }
  });
});

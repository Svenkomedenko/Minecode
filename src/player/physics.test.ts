import { describe, expect, it } from 'vitest';
import { B, IS_SOLID, mulberry32, type Body, type IBlockReader } from '../shared';
import { physics } from './physics';
import { TestWorld, makeBody } from './testWorld';

const G = 26;
const TOL = 1e-5;

/** Najveća dubina prodora tijela u čvrsti blok (0 = nema preklapanja). */
function penetration(w: IBlockReader, b: Body, table = IS_SOLID): number {
  const h = b.width / 2;
  let worst = 0;
  for (let x = Math.floor(b.pos.x - h); x <= Math.floor(b.pos.x + h); x++)
    for (let y = Math.floor(b.pos.y); y <= Math.floor(b.pos.y + b.height); y++)
      for (let z = Math.floor(b.pos.z - h); z <= Math.floor(b.pos.z + h); z++) {
        if (w.isLoaded(x, z) && table[w.getBlock(x, y, z)] !== 1) continue;
        const d = Math.min(
          b.pos.x + h - x, x + 1 - b.pos.x + h, b.pos.y + b.height - y, y + 1 - b.pos.y, b.pos.z + h - z, z + 1 - b.pos.z + h,
        );
        worst = Math.max(worst, d);
      }
  return worst;
}

const floor = (): TestWorld => new TestWorld().fill(-10, 10, 0, 0, -10, 10, B.LOAM);

describe('moveBody', () => {
  it('stoji mirno na tlu, s gravitacijom i bez nje', () => {
    const w = floor();
    const b = makeBody(0.5, 1, 0.5);
    for (let i = 0; i < 200; i++) {
      b.vel.y -= G / 60;
      expect(physics.moveBody(w, b, 1 / 60)).toEqual({ hitX: false, hitY: true, hitZ: false });
      expect(b.pos).toEqual({ x: 0.5, y: 1, z: 0.5 });
      expect(b.onGround).toBe(true);
    }
    physics.moveBody(w, b, 1 / 60);
    expect(b.onGround).toBe(true);
  });

  it('staje točno uz zid i klizi duž njega bez zapinjanja na spojevima', () => {
    const w = floor().fill(3, 3, 1, 3, -10, 10, B.STORMSTONE);
    const b = makeBody(0.5, 1, 0.5);
    for (let i = 0; i < 60; i++) {
      b.vel.x = 5;
      b.vel.y = -1;
      b.vel.z = 4;
      const r = physics.moveBody(w, b, 1 / 60);
      expect(r.hitZ).toBe(false);
    }
    expect(b.pos.x).toBeCloseTo(2.7, 6);
    expect(b.vel.x).toBe(0);
    expect(b.pos.z).toBeCloseTo(4.5, 6);
  });

  it('u uglu se zaustavlja na obje osi i može izaći', () => {
    const w = floor().fill(3, 3, 1, 3, -10, 10, B.LOAM).fill(-10, 10, 1, 3, 3, 3, B.LOAM);
    const b = makeBody(2, 1, 2);
    for (let i = 0; i < 50; i++) {
      b.vel.x = b.vel.z = 9;
      physics.moveBody(w, b, 0.1);
    }
    expect(b.pos.x).toBeCloseTo(2.7, 6);
    expect(b.pos.z).toBeCloseTo(2.7, 6);
    b.vel.x = b.vel.z = -5;
    expect(physics.moveBody(w, b, 0.1)).toEqual({ hitX: false, hitY: false, hitZ: false });
    expect(b.pos.x).toBeCloseTo(2.2, 6);
  });

  it('udara glavom u strop', () => {
    const w = floor().fill(-2, 2, 3, 3, -2, 2, B.LOAM);
    const b = makeBody(0.5, 1, 0.5);
    b.vel.y = 8;
    expect(physics.moveBody(w, b, 0.1).hitY).toBe(true);
    expect(b.pos.y).toBeCloseTo(1.25, 6);
    expect(b.vel.y).toBe(0);
    expect(b.onGround).toBe(false);
  });

  it('prolazi tunelom visine 2 i širine 1', () => {
    const w = new TestWorld().fill(-1, 1, 0, 4, -20, 20, B.STORMSTONE).fill(0, 0, 1, 2, -20, 20, B.AIR);
    const b = makeBody(0.5, 1, 15);
    for (let i = 0; i < 100; i++) {
      b.vel.z = -6;
      b.vel.x = i % 2 ? 1 : -1;
      b.vel.y -= 1;
      expect(physics.moveBody(w, b, 0.04).hitZ).toBe(false);
    }
    expect(b.pos.z).toBeCloseTo(-9, 4);
  });

  it('ni ogromna brzina uz dt = 0.1 ne prolazi kroz tanak blok', () => {
    const w = floor().fill(5, 5, 1, 4, -10, 10, B.LOAM);
    const b = makeBody(0.5, 1, 0.5);
    b.vel.x = 900;
    physics.moveBody(w, b, 0.1);
    expect(b.pos.x).toBeCloseTo(4.7, 6);
    const c = makeBody(0.5, 60, 0.5);
    c.vel.y = -5000;
    physics.moveBody(w, c, 0.1);
    expect(c.pos.y).toBeCloseTo(1, 6);
    expect(c.onGround).toBe(true);
  });

  it('nasumično kretanje nikad ne ulazi u blok', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const rnd = mulberry32(seed);
      const w = new TestWorld();
      for (let x = -9; x <= 9; x++)
        for (let z = -9; z <= 9; z++)
          for (let y = 0; y <= 12; y++) {
            const edge = Math.abs(x) === 9 || Math.abs(z) === 9 || y === 0 || y === 12;
            if (edge || rnd() < 0.22) w.put(x, y, z, B.STORMSTONE);
          }
      w.fill(0, 0, 5, 7, 0, 0, B.AIR);
      const b = makeBody(0.5, 5, 0.5);
      for (let i = 0; i < 2500; i++) {
        const dt = [1 / 120, 1 / 60, 1 / 30, 0.1][Math.floor(rnd() * 4)]!;
        b.vel.y -= G * dt;
        if (rnd() < 0.3) {
          b.vel.x = (rnd() - 0.5) * 40;
          b.vel.z = (rnd() - 0.5) * 40;
        }
        if (rnd() < 0.1) b.vel.y = (rnd() - 0.3) * 30;
        const opts = { creature: rnd() < 0.5, stepUp: rnd() < 0.3 ? 1 : 0, edgeGuard: rnd() < 0.2 };
        const before = { ...b.pos };
        const v = { ...b.vel };
        physics.moveBody(w, b, dt, opts);
        expect(penetration(w, b)).toBeLessThan(TOL);
        expect(Math.abs(b.pos.x - before.x)).toBeLessThanOrEqual(Math.abs(v.x * dt) + TOL);
        expect(Math.abs(b.pos.z - before.z)).toBeLessThanOrEqual(Math.abs(v.z * dt) + TOL);
      }
    }
  });

  it('neučitani chunk je zid, a tijelo u njemu miruje', () => {
    const w = floor();
    w.unloaded.add('0,0');
    const b = makeBody(-2, 1, 3);
    b.vel.x = 50;
    expect(physics.moveBody(w, b, 0.1).hitX).toBe(true);
    expect(b.pos.x).toBeCloseTo(-0.3, 6);
    const c = makeBody(3, 5, 3);
    c.vel.y = -10;
    physics.moveBody(w, c, 0.1);
    expect(c.pos).toEqual({ x: 3, y: 5, z: 3 });
    expect(c.vel.y).toBe(0);
  });

  it('zavjesa propušta igrača, a zaustavlja biće', () => {
    const w = floor().fill(2, 2, 1, 2, -5, 5, B.CURTAIN);
    const p = makeBody(1, 1, 0.5);
    p.vel.x = 20;
    physics.moveBody(w, p, 0.1);
    expect(p.pos.x).toBeCloseTo(3, 6);
    const c = makeBody(1, 1, 0.5);
    c.vel.x = 20;
    expect(physics.moveBody(w, c, 0.1, { creature: true }).hitX).toBe(true);
    expect(c.pos.x).toBeCloseTo(1.7, 6);
  });

  it('stepUp se penje na blok, ali ne na dva', () => {
    const w = floor().fill(2, 5, 1, 1, -5, 5, B.LOAM).fill(4, 5, 2, 3, -5, 5, B.LOAM);
    const b = makeBody(1, 1, 0.5);
    for (let i = 0; i < 40; i++) {
      b.vel.x = 4;
      b.vel.y = -1;
      physics.moveBody(w, b, 1 / 30, { stepUp: 1 });
    }
    expect(b.pos.y).toBe(2);
    expect(b.pos.x).toBeCloseTo(3.7, 6);
  });

  it('edgeGuard ne dopušta pad s ruba', () => {
    const w = new TestWorld().put(0, 0, 0, B.LOAM);
    for (const dt of [1 / 60, 0.1]) {
      const b = makeBody(0.5, 1, 0.5);
      for (let i = 0; i < 100; i++) {
        b.vel.x = 4;
        b.vel.z = -3;
        b.vel.y = -0.2;
        physics.moveBody(w, b, dt, { edgeGuard: true });
        expect(b.onGround).toBe(true);
      }
      expect(b.pos.x).toBeGreaterThan(1);
      expect(b.pos.y).toBe(1);
    }
  });

  it('tijelo zatečeno u bloku izlazi najkraćim putem', () => {
    const w = floor().put(1, 1, 0, B.LOAM);
    const b = makeBody(0.9, 1, 0.5);
    physics.moveBody(w, b, 1 / 60);
    expect(b.pos.x).toBeCloseTo(0.7, 6);
    expect(penetration(w, b)).toBeLessThan(TOL);
    const shaft = new TestWorld().fill(-1, 1, 0, 3, -1, 1, B.LOAM).fill(0, 0, 2, 9, 0, 0, B.AIR);
    const c = makeBody(0.5, 1, 0.5);
    physics.moveBody(shaft, c, 1 / 60);
    expect(c.pos.y).toBeCloseTo(2, 6);
  });

  it('zazidano tijelo bez slobodnog mjesta ne propada', () => {
    const w = new TestWorld().fill(-5, 5, 0, 10, -5, 5, B.LOAM);
    const b = makeBody(0.5, 4, 0.5);
    for (let i = 0; i < 100; i++) {
      b.vel.y -= 1;
      physics.moveBody(w, b, 0.05);
    }
    expect(b.pos.y).toBe(4);
  });

  it('razlikuje gaženje vode i glavu pod vodom', () => {
    const w = floor().fill(-5, 5, 1, 1, -5, 5, B.WATER);
    const b = makeBody(0.5, 1, 0.5);
    physics.moveBody(w, b, 1 / 60);
    expect([b.inWater, b.submerged]).toEqual([true, false]);
    w.fill(-5, 5, 2, 2, -5, 5, B.WATER);
    physics.moveBody(w, b, 1 / 60);
    expect([b.inWater, b.submerged]).toEqual([true, true]);
  });
});

describe('raycast', () => {
  it('vraća blok, normalu i udaljenost, a vodu preskače', () => {
    const w = new TestWorld().put(0, 0, -4, B.LOAM).put(0, 0, -2, B.WATER);
    const hit = physics.raycast(w, { x: 0.5, y: 0.5, z: 0.5 }, { x: 0, y: 0, z: -1 }, 5);
    expect(hit).toEqual({ x: 0, y: 0, z: -4, id: B.LOAM, nx: 0, ny: 0, nz: 1, distance: 3.5 });
    expect(physics.raycast(w, { x: 0.5, y: 0.5, z: 0.5 }, { x: 0, y: 0, z: -1 }, 3.4)).toBeNull();
    expect(physics.raycast(w, { x: 0.5, y: 0.5, z: 0.5 }, { x: 0, y: 0, z: 0 }, 5)).toBeNull();
  });

  it('iz bloka biljke vraća biljku s normalom ulazne stranice', () => {
    const w = new TestWorld().put(0, 0, 0, B.WINDGRASS);
    const hit = physics.raycast(w, { x: 0.5, y: 0.9, z: 0.5 }, { x: 0.1, y: -0.9, z: 0 }, 5);
    expect(hit).toMatchObject({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, distance: 0 });
  });

  it('slaže se s gustim uzorkovanjem', () => {
    const rnd = mulberry32(99);
    const w = new TestWorld();
    for (let x = -6; x <= 6; x++)
      for (let y = -6; y <= 6; y++)
        for (let z = -6; z <= 6; z++) if (rnd() < 0.08) w.put(x, y, z, rnd() < 0.2 ? B.WATER : B.LOAM);
    let compared = 0;
    for (let n = 0; n < 1500; n++) {
      const o = { x: (rnd() - 0.5) * 6, y: (rnd() - 0.5) * 6, z: (rnd() - 0.5) * 6 };
      const v = { x: rnd() - 0.5, y: rnd() - 0.5, z: rnd() - 0.5 };
      const len = Math.hypot(v.x, v.y, v.z);
      const d = { x: v.x / len, y: v.y / len, z: v.z / len };
      const hit = physics.raycast(w, o, d, 5);
      const limit = hit ? hit.distance : 5;
      for (let t = 0; t < limit - 1e-6; t += 0.01) {
        const id = w.getBlock(Math.floor(o.x + d.x * t), Math.floor(o.y + d.y * t), Math.floor(o.z + d.z * t));
        expect(id === B.AIR || id === B.WATER).toBe(true);
      }
      if (!hit) continue;
      compared++;
      const t = hit.distance + 1e-6;
      expect([Math.floor(o.x + d.x * t), Math.floor(o.y + d.y * t), Math.floor(o.z + d.z * t)]).toEqual([hit.x, hit.y, hit.z]);
      expect(Math.abs(hit.nx) + Math.abs(hit.ny) + Math.abs(hit.nz)).toBe(1);
      expect(hit.nx * d.x + hit.ny * d.y + hit.nz * d.z).toBeLessThan(0);
    }
    expect(compared).toBeGreaterThan(300);
  });
});

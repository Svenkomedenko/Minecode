import { describe, expect, it } from 'vitest';
import { B, mulberry32 } from '../../shared';
import { layerOf } from '../textures/keys';
import { packA, packB, unpack } from './format';
import { ChunkMesher } from './mesher';
import { TestVolume, areaVector, quadsOf, type Quad } from './testVolume';
import { OCCLUDES } from './volume';

const mesher = new ChunkMesher();
const build = (v: TestVolume) => mesher.build(v.input);
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const byDir = (quads: Quad[], dir: number): Quad[] => quads.filter((q) => q[0].dir === dir);

function randomTerrain(seed: number, ids: readonly number[], density: number): TestVolume {
  const r = mulberry32(seed), v = new TestVolume();
  for (let y = 10; y < 26; y++)
    for (let z = -16; z < 32; z++)
      for (let x = -16; x < 32; x++) if (r() < density) v.set(x, y, z, ids[Math.floor(r() * ids.length)]!);
  return v;
}

describe('zapis vrha', () => {
  it('vraća iste vrijednosti', () => {
    const v = { x: 16, y: 64, z: 15.0625, dir: 6, layer: 127, u: 16, v: 64, ao: 3, sky: 15, block: 14.5, sway: 1 };
    expect(unpack(packA(256, 1024, 241, 6), packB(127, 16, 64, 3, 30, 29, 1))).toEqual(v);
  });
});

describe('greedy meshing', () => {
  it('prazan chunk daje praznu mrežu', () => {
    const r = build(new TestVolume());
    expect(r.solid.length + r.liquid.length).toBe(0);
    expect(r.minY).toBeGreaterThan(r.maxY);
    expect(r.light).toBeNull();
  });

  it('jednobojna ravnina ima po jednu plohu odozgo i odozdo', () => {
    const r = build(new TestVolume().fill(-16, 20, -16, 31, 20, 31, B.STORMSTONE));
    const q = quadsOf(r.solid);
    expect(q).toHaveLength(2);
    expect(byDir(q, 2)).toHaveLength(1);
    expect(byDir(q, 3)).toHaveLength(1);
    expect([r.minY, r.maxY]).toEqual([20, 21]);
    const top = byDir(q, 2)[0]!;
    expect(Math.max(...top.map((v) => v.u))).toBe(16);
    expect(Math.max(...top.map((v) => v.v))).toBe(16);
  });

  it('ukupna površina po smjeru jednaka je naivnoj', () => {
    const v = randomTerrain(5, [B.STORMSTONE, B.LOAM, B.MOSS_TEAL, B.PLANKS], 0.55);
    const expected = [0, 0, 0, 0, 0, 0];
    for (let y = 0; y < 64; y++)
      for (let z = 0; z < 16; z++)
        for (let x = 0; x < 16; x++) {
          if (!v.get(x, y, z)) continue;
          DIRS.forEach(([dx, dy, dz], d) => { if (!OCCLUDES[v.get(x + dx, y + dy, z + dz)]) expected[d]!++; });
        }
    const actual = [0, 0, 0, 0, 0, 0];
    const quads = quadsOf(build(v).solid);
    for (const q of quads) actual[q[0].dir]! += Math.hypot(...areaVector(q));
    actual.forEach((a, d) => expect(a).toBeCloseTo(expected[d]!, 5));
    expect(quads.length).toBeLessThan(expected.reduce((a, b) => a + b, 0));
  });

  it('svaka ploha gleda prema van, a tekstura nije zrcaljena', () => {
    const v = randomTerrain(9, [B.STORMSTONE, B.LOAM], 0.4);
    for (const q of quadsOf(build(v).solid)) {
      const n = areaVector(q), d = DIRS[q[0].dir]!, len = Math.hypot(...n);
      n.forEach((c, k) => expect(c / len).toBeCloseTo(d[k]!, 5));
      // u raste za širinu, v za visinu: površina u teksturi odgovara stvarnoj.
      const u = Math.max(...q.map((p) => p.u)), h = Math.max(...q.map((p) => p.v));
      expect(u * h).toBeCloseTo(len, 5);
    }
  });

  it('bočna tekstura stoji uspravno: v = 0 je gore', () => {
    const quads = quadsOf(build(new TestVolume().fill(4, 10, 4, 6, 12, 4, B.MOSS_TEAL)).solid);
    for (const q of quads.filter((p) => p[0].dir !== 2 && p[0].dir !== 3)) for (const p of q) expect(p.y + p.v).toBe(13);
    expect(new Set(byDir(quads, 2).map((q) => q[0].layer))).toEqual(new Set([layerOf('moss_teal_top')]));
    expect(new Set(byDir(quads, 3).map((q) => q[0].layer))).toEqual(new Set([layerOf('loam')]));
  });

  it('na granici chunka nema stranica prema punom susjedu ni duplih stranica', () => {
    const closed = build(new TestVolume().fill(-16, 10, -16, 31, 12, 31, B.LOAM));
    expect(quadsOf(closed.solid).every((q) => q[0].dir === 2 || q[0].dir === 3)).toBe(true);
    const open = build(new TestVolume().fill(0, 10, 0, 31, 12, 31, B.LOAM));
    const west = byDir(quadsOf(open.solid), 1);
    expect(west.reduce((s, q) => s + Math.hypot(...areaVector(q)), 0)).toBe(48);
    expect(west.every((q) => q.every((p) => p.x === 0))).toBe(true);
    // Blok u susjednom chunku ne daje plohe u ovom.
    expect(build(new TestVolume().set(16, 10, 4, B.LOAM)).solid.length).toBe(0);
  });

  it('zasjenjenje: ugao uz zid je taman, a dijagonala okrenuta prema svjetlijem paru', () => {
    const v = new TestVolume().fill(-16, 10, -16, 31, 10, 31, B.STORMSTONE).set(8, 11, 8, B.STORMSTONE);
    const floor = byDir(quadsOf(build(v).solid), 2).filter((q) => q[0].y === 11);
    const cell = (x: number, z: number): Quad => floor.find((q) =>
      Math.min(...q.map((p) => p.x)) <= x && Math.max(...q.map((p) => p.x)) > x && Math.min(...q.map((p) => p.z)) <= z && Math.max(...q.map((p) => p.z)) > z)!;
    // Dijagonalno od stupa samo je jedan vrh zasjenjen.
    for (const [x, z] of [[7, 7], [9, 7], [7, 9], [9, 9]] as const) {
      const q = cell(x, z);
      const dark = q.findIndex((p) => p.ao < 3);
      expect(q.filter((p) => p.ao < 3)).toHaveLength(1);
      expect([q[dark]!.x, q[dark]!.z]).toEqual([x < 8 ? 8 : 9, z < 8 ? 8 : 9]);
      // Podjela ide kroz vrhove 0 i 2, pa tamni vrh mora biti 1 ili 3.
      expect(dark % 2).toBe(1);
    }
    expect(cell(8, 7).filter((p) => p.ao < 3)).toHaveLength(2);
  });

  it('spaja plohu samo uz stalne vrijednosti uglova', () => {
    const v = new TestVolume().fill(-16, 10, -16, 31, 10, 31, B.STORMSTONE).fill(8, 11, -16, 8, 11, 31, B.STORMSTONE);
    const strip = byDir(quadsOf(build(v).solid), 2).filter((q) => q.every((p) => p.x >= 7 && p.x <= 8 && p.y === 11));
    // Pojas uz zid spojen je po duljini, a prijelaz sjene ostaje unutar jednog bloka.
    expect(strip).toHaveLength(1);
    for (const p of strip[0]!) expect(p.ao).toBe(p.x === 8 ? 1 : 3);
  });
});

describe('posebni oblici', () => {
  it('staklo i lišće nemaju unutarnjih stranica', () => {
    const glass = build(new TestVolume().fill(4, 10, 4, 5, 11, 5, B.SKYGLASS));
    expect(glass.opaqueQuads).toBe(0);
    expect(quadsOf(glass.solid).reduce((s, q) => s + Math.hypot(...areaVector(q)), 0)).toBe(24);
    const leaves = quadsOf(build(new TestVolume().set(4, 10, 4, B.LEAF_WIND).set(5, 10, 4, B.LEAF_EMBER)).solid);
    // Naličje udvostručuje vanjskih deset stranica; zajednička se ne crta.
    expect(leaves.reduce((s, q) => s + Math.hypot(...areaVector(q)), 0)).toBe(20);
  });

  it('biljka su dvije ukrižene plohe s obje strane i ne skriva tlo', () => {
    const r = build(new TestVolume().fill(4, 10, 4, 4, 10, 4, B.MOSS_TEAL).set(4, 11, 4, B.WINDGRASS));
    const q = quadsOf(r.solid);
    expect(r.opaqueQuads).toBe(6);
    const cross = q.filter((p) => p[0].dir === 6);
    expect(cross).toHaveLength(4);
    for (const p of cross.flat()) {
      expect(p.x >= 4 && p.x <= 5 && p.z >= 4 && p.z <= 5).toBe(true);
      expect(p.sway).toBe(p.y === 12 ? 1 : 0);
    }
  });

  it('voda je zasebna mreža sa sniženom površinom', () => {
    const v = new TestVolume().fill(3, 9, 3, 6, 9, 6, B.LOAM).fill(4, 10, 4, 5, 11, 5, B.WATER);
    const r = build(v);
    const water = quadsOf(r.liquid);
    expect(byDir(water, 2)[0]!.every((p) => p.y === 11.875)).toBe(true);
    expect(byDir(water, 3)).toHaveLength(0);
    for (const q of byDir(water, 0)) for (const p of q) expect([10, 11, 11.875]).toContain(p.y);
    expect(quadsOf(r.solid).every((q) => q[0].layer === layerOf('loam'))).toBe(true);
  });

  it('zavjesa ne skriva zid iza sebe', () => {
    const q = quadsOf(build(new TestVolume().set(4, 10, 4, B.STORMSTONE).set(5, 10, 4, B.CURTAIN)).solid);
    expect(byDir(q, 0).some((p) => p[0].x === 5 && p[0].layer === layerOf('stormstone'))).toBe(true);
  });
});

describe('brzina', () => {
  it('svjetlo i mreža gustog terena ostaju daleko ispod trajanja okvira', () => {
    const v = randomTerrain(3, [B.STORMSTONE, B.LOAM, B.LEAF_WIND], 0.7);
    for (let i = 0; i < 5; i++) build(v);
    const t = performance.now();
    for (let i = 0; i < 20; i++) build(v);
    // Granica je široka zbog sporih strojeva u CI-ju; izmjereno je višestruko manje.
    expect((performance.now() - t) / 20).toBeLessThan(60);
  });
});

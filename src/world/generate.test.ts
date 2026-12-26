import { beforeAll, describe, expect, it } from 'vitest';
import {
  B, BEACON_RADIUS, BIOMES, blockIndex, CHUNK_HEIGHT, CHUNK_SIZE, CHUNK_VOLUME, IS_SOLID, REACH, type Vec3,
} from '../shared';
import { generateChunk, terrainFor } from './generate';
import { beaconY } from './ruins';
import { Column } from './terrain';

const SEEDS = [0, 1, 2, 7, 42, 1337, -5, 99991, 2147483647, -2147483648];
const LEAVES: readonly number[] = [B.LEAF_WIND, B.LEAF_EMBER, B.LEAF_FROST];
const TRUNKS: readonly number[] = [B.TRUNK_WIND, B.TRUNK_EMBER, B.TRUNK_FROST];
const MOSS: readonly number[] = BIOMES.map((b) => b.surface);

/** Isječak svijeta oko ishodišta, složen od samostalno generiranih chunkova. */
class Region {
  private readonly chunks: Uint8Array[] = [];

  constructor(readonly seed: number, readonly r: number) {
    for (let cx = -r; cx < r; cx++) for (let cz = -r; cz < r; cz++) this.chunks.push(generateChunk(seed, cx, cz));
  }

  get(x: number, y: number, z: number): number {
    if (y < 0 || y >= CHUNK_HEIGHT) return B.AIR;
    return this.chunks[((x >> 4) + this.r) * this.r * 2 + (z >> 4) + this.r]![blockIndex(x & 15, y, z & 15)]!;
  }

  each(f: (x: number, y: number, z: number, id: number) => void): void {
    const n = this.r * CHUNK_SIZE;
    for (let x = -n + 1; x < n - 1; x++)
      for (let z = -n + 1; z < n - 1; z++)
        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          const id = this.get(x, y, z);
          if (id !== B.AIR) f(x, y, z, id);
        }
  }
}

const beacons = (seed: number, r: number): Vec3[] =>
  terrainFor(seed).collectBeacons(0, 0, r).map((b) => ({ x: b.x, y: beaconY(b), z: b.z }));

describe('generateChunk', () => {
  it('daje isti rezultat bez obzira na redoslijed i prethodni seed', () => {
    const a = generateChunk(5, 3, -4);
    const b = generateChunk(5, 0, 0);
    generateChunk(6, 1, 1);
    expect(generateChunk(5, 0, 0)).toEqual(b);
    for (let i = 0; i < 40; i++) generateChunk(5, i - 20, 7);
    expect(generateChunk(5, 3, -4)).toEqual(a);
    expect(a).toHaveLength(CHUNK_VOLUME);
    expect(generateChunk(6, 0, 0)).not.toEqual(b);
  });

  it('ima česte otoke i praznine između njih te sva tri bioma', () => {
    const t = terrainFor(11);
    const c = new Column();
    let land = 0;
    const biomes = new Set<number>();
    const n = 300;
    for (let x = -n; x < n; x += 4)
      for (let z = -n; z < n; z += 4) {
        t.column(x, z, c);
        if (c.island) {
          land++;
          biomes.add(c.biome);
          expect(c.top).toBeLessThanOrEqual(48);
          expect(c.bottom).toBeGreaterThanOrEqual(1);
          expect(c.bottom).toBeLessThanOrEqual(c.top);
        }
      }
    const share = land / (n / 2) ** 2;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.6);
    expect(biomes.size).toBe(3);
  });
});

describe.each(SEEDS)('okolica početka, seed %i', (seed) => {
  let region: Region;
  let spawn: Vec3;
  beforeAll(() => {
    region = new Region(seed, 6);
    spawn = terrainFor(seed).start().spawn;
  });

  it('voda je zatvorena', () => {
    let water = 0;
    region.each((x, y, z, id) => {
      if (id !== B.WATER) return;
      water++;
      for (const n of [region.get(x, y - 1, z), region.get(x + 1, y, z), region.get(x - 1, y, z), region.get(x, y, z + 1), region.get(x, y, z - 1)])
        if (n !== B.WATER && IS_SOLID[n] !== 1) throw new Error(`Voda istječe kod ${x},${y},${z}`);
    });
    expect(water).toBeGreaterThan(100);
  });

  it('šavovi: krošnje i debla nisu odrezani na granici chunka', () => {
    // Svako živo deblo mora imati lišće svoje vrste u blizini, i preko granice.
    region.each((x, y, z, id) => {
      const k = TRUNKS.indexOf(id);
      if (k < 0 || Math.max(Math.abs(x), Math.abs(z)) > 85 || TRUNKS.includes(region.get(x, y + 1, z))) return;
      let near = 0;
      for (let dx = -2; dx <= 2; dx++) for (let dy = 0; dy <= 3; dy++) for (let dz = -2; dz <= 2; dz++) if (region.get(x + dx, y + dy, z + dz) === LEAVES[k]) near++;
      if (near < 3) throw new Error(`Golo deblo kod ${x},${y},${z}`);
    });
  });

  it('u krugu od 48 blokova ima svega za prvi svjetionik', () => {
    const count = new Map<number, number>();
    let trees = 0;
    region.each((x, y, z, id) => {
      if (Math.abs(x - spawn.x) > 49 || Math.abs(z - spawn.z) > 49 || Math.hypot(x + 0.5 - spawn.x, y - spawn.y, z + 0.5 - spawn.z) > 48) return;
      count.set(id, (count.get(id) ?? 0) + 1);
      if (TRUNKS.includes(id) && MOSS.includes(region.get(x, y - 1, z))) trees++;
    });
    const n = (id: number): number => count.get(id) ?? 0;
    expect(n(B.ORE_SPARK)).toBeGreaterThanOrEqual(4);
    expect(n(B.ORE_THUNDER)).toBeGreaterThanOrEqual(12);
    expect(n(B.ORE_EMBER)).toBeGreaterThanOrEqual(12);
    expect(n(B.GLASS_SAND)).toBeGreaterThanOrEqual(12);
    expect(n(B.CLOUD_CLAY)).toBeGreaterThanOrEqual(12);
    expect(trees).toBeGreaterThanOrEqual(15);
  });

  it('početna točka je na otvorenom, uz stablo, izvan ugaslog kruga', () => {
    const x = Math.floor(spawn.x);
    const z = Math.floor(spawn.z);
    expect(MOSS).toContain(region.get(x, spawn.y - 1, z));
    for (let y = spawn.y; y < CHUNK_HEIGHT; y++) expect(region.get(x, y, z)).toBe(B.AIR);
    let tree = Infinity;
    region.each((tx, y, tz, id) => {
      if (TRUNKS.includes(id) && Math.abs(y - spawn.y) < 5) tree = Math.min(tree, Math.hypot(tx - x, tz - z));
    });
    expect(tree).toBeLessThan(16);
    const d = beacons(seed, 200).map((b) => Math.hypot(b.x - x, b.z - z)).sort((a, b) => a - b);
    expect(d[0]).toBeGreaterThan(BEACON_RADIUS + 1);
    expect(d[0]).toBeLessThanOrEqual(45);
  });

  it('svjetionici točno odgovaraju blokovima i dostupni su s tla', () => {
    const found: string[] = [];
    region.each((x, y, z, id) => {
      if (id === B.BEACON_OFF) found.push(`${x},${y},${z}`);
    });
    const sites = beacons(seed, 200).filter((b) => Math.max(Math.abs(b.x + 0.5), Math.abs(b.z + 0.5)) < 95);
    expect(found.sort()).toEqual(sites.map((b) => `${b.x},${b.y},${b.z}`).sort());
    for (const b of sites) {
      if (Math.max(Math.abs(b.x), Math.abs(b.z)) > 88) continue;
      const ground = [4, 3].find((h) => region.get(b.x, b.y - h - 1, b.z) === B.ANCIENT && region.get(b.x + 1, b.y - h, b.z) === B.AIR);
      expect(ground).toBeDefined();
      // Oko stupa se može stajati, a oči su dovoljno blizu svjetioniku.
      const eye = b.y - ground! + 1.58;
      expect(IS_SOLID[region.get(b.x + 2, b.y - ground! - 1, b.z)]).toBe(1);
      expect(Math.hypot(1.5, b.y + 0.5 - eye)).toBeLessThan(REACH);
    }
  });

  it('u ugaslom krugu nema živog tla, bilja ni lišća, a suha stabla stoje na ugaslom tlu', () => {
    const sites = beacons(seed, 300);
    let dead = 0;
    region.each((x, y, z, id) => {
      if (id === B.DEADWOOD && region.get(x, y - 1, z) === B.WITHERED && region.get(x, y + 1, z) === B.DEADWOOD) {
        dead++;
        expect(region.get(x, y + 2, z)).toBe(B.DEADWOOD);
      }
      if (!MOSS.includes(id) && !TRUNKS.includes(id) && id !== B.WITHERED && id !== B.DEADWOOD) return;
      const d = Math.min(...sites.map((b) => Math.hypot(b.x - x, b.z - z)));
      const alive = MOSS.includes(id) || (TRUNKS.includes(id) && MOSS.includes(region.get(x, y - 1, z)));
      if (d <= BEACON_RADIUS ? alive : id === B.WITHERED || (id === B.DEADWOOD && d > BEACON_RADIUS + 1)) throw new Error(`Pogrešno tlo ${id} kod ${x},${y},${z}`);
    });
    expect(dead).toBeGreaterThan(2);
  });
});

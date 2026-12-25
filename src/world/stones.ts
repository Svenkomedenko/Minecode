import { B, BIOMES, hash3, mulberry32, type BlockId } from '../shared';
import type { ChunkBuffer } from './buffer';
import { ISLE_CELL, ISLE_REACH, MAX_WARP, type Island } from './islands';
import { CellMemo } from './noise';
import { Column, type Terrain } from './terrain';

/** Lebdeći kamen: gazište u nizu između otoka ili usamljena krhotina. */
interface Stone {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
  readonly drop: number;
  /** Gornji sloj prati biom, inače je goli olujnik. */
  readonly mossy: boolean;
}

const MAX_CHAIN_GAP = 30;
const DEBRIS_CELL = 26;
const STONE_REACH = 4;

/** Krhotine i nizovi gazišta. Sve je izvedeno iz terena, pa ne ovisi o redoslijedu chunkova. */
export class StoneField {
  private readonly c = new Column();
  private readonly chains = new CellMemo<readonly Stone[]>((i, j) => this.makeChain(i, j));
  private readonly debris = new CellMemo<Stone | null>((i, j) => this.makeDebris(i, j));

  constructor(private readonly t: Terrain) {}

  /** Niz vodi od manjeg otoka do najbližeg susjeda; od para otoka gradi ga samo jedan. */
  private makeChain(i: number, j: number): readonly Stone[] {
    const from = this.t.islands.isles.get(i, j);
    if (!from || hash3(from.id, 4, 0, 0) % 100 >= 42) return [];
    const around = this.t.islands.within(from.x, from.z, from.x, from.z, from.r + MAX_CHAIN_GAP);
    let to: Island | null = null;
    let gap = Infinity;
    for (const s of around) {
      const d = Math.hypot(s.x - from.x, s.z - from.z) - s.r - from.r;
      if (s !== from && d < gap) {
        gap = d;
        to = s;
      }
    }
    return to ? this.link(from, to) : [];
  }

  private link(from: Island, to: Island): readonly Stone[] {
    const len = Math.hypot(to.x - from.x, to.z - from.z);
    const ux = (to.x - from.x) / len;
    const uz = (to.z - from.z) / len;
    let start = -1;
    let end = -1;
    let y0 = 0;
    let y1 = 0;
    for (let s = 0; s <= len; s++) {
      this.t.column(Math.round(from.x + ux * s), Math.round(from.z + uz * s), this.c);
      if (this.c.island === from) {
        start = s;
        y0 = this.c.top;
      } else if (this.c.island) {
        end = s;
        y1 = this.c.top;
        break;
      }
    }
    const gap = end - start;
    if (start < 0 || end < 0 || gap < 6 || gap > MAX_CHAIN_GAP) return [];
    const rng = mulberry32(hash3(from.id, 5, 0, 0));
    const n = Math.max(1, Math.round(gap / 4.4) - 1);
    const out: Stone[] = [];
    for (let k = 1; k <= n; k++) {
      const f = k / (n + 1);
      const side = (rng() - 0.5) * 2;
      const x = Math.round(from.x + ux * (start + gap * f) - uz * side);
      const z = Math.round(from.z + uz * (start + gap * f) + ux * side);
      out.push({ x, z, y: Math.round(y0 + (y1 - y0) * f), r: 1.1 + rng() * 0.9, drop: 1 + Math.floor(rng() * 2), mossy: rng() < 0.4 });
    }
    return out;
  }

  private makeDebris(i: number, j: number): Stone | null {
    const h = hash3(this.t.seed, i, 71, j);
    if (h % 100 >= 38) return null;
    const x = i * DEBRIS_CELL + ((h >>> 8) % DEBRIS_CELL);
    const z = j * DEBRIS_CELL + ((h >>> 16) % DEBRIS_CELL);
    const r = 1.2 + ((h >>> 24) / 255) * 2;
    for (let k = 0; k < 9; k++) {
      this.t.column(x + ((k % 3) - 1) * 6, z + (Math.floor(k / 3) - 1) * 6, this.c);
      if (this.c.island) return null;
    }
    return { x, z, y: 18 + (hash3(h, 1, 0, 0) % 22), r, drop: 1 + Math.floor(r), mossy: r > 1.8 };
  }

  private surfaceAt(x: number, z: number): BlockId {
    this.t.column(x, z, this.c);
    return this.t.isWithered(this.c) ? B.WITHERED : BIOMES[this.c.biome].surface;
  }

  private stamp(buf: ChunkBuffer, s: Stone): void {
    if (s.x < buf.x0 - STONE_REACH || s.x > buf.x0 + 15 + STONE_REACH || s.z < buf.z0 - STONE_REACH || s.z > buf.z0 + 15 + STONE_REACH) return;
    for (let dy = 0; dy <= s.drop; dy++) {
      const r = s.r * (1 - dy / (s.drop + 1.5)) + 0.25;
      const n = Math.ceil(r);
      for (let dx = -n; dx <= n; dx++)
        for (let dz = -n; dz <= n; dz++)
          if (Math.hypot(dx, dz) <= r) buf.fill(s.x + dx, s.y - dy, s.z + dz, dy === 0 && s.mossy ? this.surfaceAt(s.x + dx, s.z + dz) : B.STORMSTONE);
    }
  }

  place(buf: ChunkBuffer): void {
    // Najdalji kamen niza: doseg otoka iz ćelije, izobličenje obale i razmak.
    const reach = ISLE_REACH + MAX_WARP + MAX_CHAIN_GAP + STONE_REACH + 2;
    for (let i = Math.round((buf.x0 - reach) / ISLE_CELL); i <= Math.round((buf.x0 + 15 + reach) / ISLE_CELL); i++)
      for (let j = Math.round((buf.z0 - reach) / ISLE_CELL); j <= Math.round((buf.z0 + 15 + reach) / ISLE_CELL); j++)
        for (const s of this.chains.get(i, j)) this.stamp(buf, s);
    for (let i = Math.floor((buf.x0 - STONE_REACH) / DEBRIS_CELL); i <= Math.floor((buf.x0 + 15 + STONE_REACH) / DEBRIS_CELL); i++)
      for (let j = Math.floor((buf.z0 - STONE_REACH) / DEBRIS_CELL); j <= Math.floor((buf.z0 + 15 + STONE_REACH) / DEBRIS_CELL); j++) {
        const s = this.debris.get(i, j);
        if (s) this.stamp(buf, s);
      }
  }
}

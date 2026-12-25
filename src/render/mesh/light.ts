import { B, CHUNK_SIZE, IS_OPAQUE, LIGHT_LEVEL } from '../../shared';
import { VAREA, VH, VSIZE, VW, type YRange } from './volume';

export const MAX_LIGHT = 15;
/** Svjetlo koje more oluje odbija prema trbuhu otoka. */
export const GLOW_FROM_BELOW = 9;
const BLOCKED = 16;

/** Gubitak svjetla pri ulasku u blok; BLOCKED = ne propušta. */
export const ATTENUATION: Uint8Array = (() => {
  const t = new Uint8Array(256).fill(1);
  for (let id = 0; id < IS_OPAQUE.length; id++) if (IS_OPAQUE[id]) t[id] = BLOCKED;
  t[B.WATER] = 2;
  t[B.LEAF_WIND] = t[B.LEAF_EMBER] = t[B.LEAF_FROST] = 2;
  t[B.CURTAIN] = 4; // tkanina propušta malo svjetla
  return t;
})();

/** Vodoravna udaljenost stupca od srednjeg chunka s rubom; slabije svjetlo do njega ne stiže. */
const REACH: Uint8Array = (() => {
  const t = new Uint8Array(VAREA);
  const lo = CHUNK_SIZE - 1, hi = CHUNK_SIZE * 2;
  const d = (v: number): number => (v < lo ? lo - v : v > hi ? v - hi : 0);
  for (let z = 0; z < VW; z++) for (let x = 0; x < VW; x++) t[x + z * VW] = d(x) + d(z);
  return t;
})();

const STEPS = [1, -1, VW, -VW, VAREA, -VAREA] as const;

/**
 * Poplava svjetla kroz volumen. Red je razvrstan po razini (popis u polju next), pa se
 * svaka ćelija obradi najviše jednom, s konačnom vrijednošću, i ništa se ne alocira.
 */
export class LightEngine {
  readonly sky = new Uint8Array(VSIZE);
  readonly block = new Uint8Array(VSIZE);
  private readonly next = new Int32Array(VSIZE);
  private readonly head = new Int32Array(MAX_LIGHT + 1);
  private readonly floor = new Uint8Array(VAREA);

  /** range je raspon slojeva s blokovima u svih devet chunkova. */
  compute(blocks: Uint8Array, range: YRange): void {
    // Jedan sloj zraka ispod i iznad dovoljan je za najkraći put oko otoka.
    const y0 = range.min, y1 = Math.min(VH - 1, range.max + 2);
    this.sky.fill(0);
    this.block.fill(0);
    this.sky.fill(MAX_LIGHT, y1 * VAREA);
    this.floodSky(blocks, y0, y1);
    this.floodBlocks(blocks, y0, y1);
    // Ispod otoka je praznina: vrijednosti najnižeg sloja vrijede i niže.
    for (let y = y0 - 1; y >= 0; y--) {
      this.sky.copyWithin(y * VAREA, y0 * VAREA, (y0 + 1) * VAREA);
      this.block.copyWithin(y * VAREA, y0 * VAREA, (y0 + 1) * VAREA);
    }
  }

  private push(i: number, level: number): void {
    this.next[i] = this.head[level]!;
    this.head[level] = i;
  }

  private floodSky(blocks: Uint8Array, y0: number, y1: number): void {
    const { sky, floor } = this;
    this.head.fill(-1);
    for (let c = 0; c < VAREA; c++) {
      let y = y1;
      while (y >= y0 && ATTENUATION[blocks[c + y * VAREA]!] === 1) {
        sky[c + y * VAREA] = MAX_LIGHT;
        y--;
      }
      floor[c] = y + 1;
    }
    // Dalje se širi samo iz stupaca koji graniče sa sjenom.
    for (let z = 0; z < VW; z++)
      for (let x = 0; x < VW; x++) {
        const c = x + z * VW;
        const f = floor[c]!;
        let top = f;
        if (x > 0) top = Math.max(top, floor[c - 1]! - 1);
        if (x < VW - 1) top = Math.max(top, floor[c + 1]! - 1);
        if (z > 0) top = Math.max(top, floor[c - VW]! - 1);
        if (z < VW - 1) top = Math.max(top, floor[c + VW]! - 1);
        top = Math.min(top, y1);
        for (let y = f; y <= top; y++) this.push(c + y * VAREA, MAX_LIGHT);
      }
    for (let c = 0; c < VAREA; c++)
      for (let i = c + y0 * VAREA, e = c + y1 * VAREA; i <= e && ATTENUATION[blocks[i]!] === 1 && sky[i]! < GLOW_FROM_BELOW; i += VAREA) {
        sky[i] = GLOW_FROM_BELOW;
        this.push(i, GLOW_FROM_BELOW);
      }
    this.spread(sky, blocks, y0, y1);
  }

  private floodBlocks(blocks: Uint8Array, y0: number, y1: number): void {
    const { block } = this;
    this.head.fill(-1);
    for (let i = y0 * VAREA, e = (y1 + 1) * VAREA; i < e; i++) {
      const l = LIGHT_LEVEL[blocks[i]!]!;
      if (l > REACH[i % VAREA]!) {
        block[i] = l;
        this.push(i, l);
      }
    }
    this.spread(block, blocks, y0, y1);
  }

  private spread(light: Uint8Array, blocks: Uint8Array, y0: number, y1: number): void {
    const { head, next } = this;
    const lo = y0 * VAREA, hi = (y1 + 1) * VAREA;
    for (let level = MAX_LIGHT; level > 1; level--) {
      let i = head[level]!;
      while (i !== -1) {
        const after = next[i]!;
        if (light[i] === level) {
          const col = i % VAREA, x = col % VW, z = (col - x) / VW;
          for (let d = 0; d < 6; d++) {
            if ((d === 0 && x === VW - 1) || (d === 1 && x === 0) || (d === 2 && z === VW - 1) || (d === 3 && z === 0)) continue;
            const n = i + STEPS[d]!;
            if (n < lo || n >= hi) continue;
            const v = level - ATTENUATION[blocks[n]!]!;
            if (v > light[n]! && v > REACH[n % VAREA]!) {
              light[n] = v;
              this.push(n, v);
            }
          }
        }
        i = after;
      }
    }
  }
}

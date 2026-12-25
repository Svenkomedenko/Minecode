import { B, BLOCKS, CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, CHUNK_VOLUME, hash3 } from '../../shared';
import { BLOCK_LAYERS } from '../textures/keys';
import { DIR_CROSS, FACES, UNITS, packA, packB } from './format';
import { LightEngine, MAX_LIGHT } from './light';
import { OCCLUDES, VAREA, VSIZE, VW, assembleVolume, occupiedRange, vIndex, type YRange } from './volume';

/** Vrh ima dva broja, ploha četiri vrha. */
export const WORDS_PER_QUAD = 8;
/** Površina vode niža je od punog bloka, pa se vidi rub obale. */
export const WATER_TOP = 14;

const NONE = 0, SOLID = 1, CUTOUT = 2, LEAF = 3, CROSS = 4, LIQUID = 5;
const CLASS: Uint8Array = Uint8Array.from({ length: 256 }, (_, id) => {
  const b = BLOCKS[id];
  if (!b || b.shape === 'none') return NONE;
  if (b.shape === 'cross') return CROSS;
  if (b.shape === 'liquid') return LIQUID;
  if (id === B.LEAF_WIND || id === B.LEAF_EMBER || id === B.LEAF_FROST) return LEAF;
  return b.opaque ? SOLID : CUTOUT;
});

/** Lišće zasjenjuje uglove kao i puni blok, ali propušta svjetlo. */
const SHADES: Uint8Array = Uint8Array.from({ length: 256 }, (_, id) => (OCCLUDES[id] || CLASS[id] === LEAF ? 1 : 0));

/**
 * Uglovi plohe po smjeru, obrnuto od kazaljke gledano izvana: gore lijevo, dolje
 * lijevo, dolje desno, gore desno. Ugao = a + 2b na pozitivnim osima.
 */
const CORNERS: readonly Uint8Array[] = FACES.map((f) => {
  const right = f.aSign > 0 ? 1 : 0, up = f.bSign > 0 ? 2 : 0;
  return Uint8Array.of(1 - right + up, 1 - right + 2 - up, right + 2 - up, right + up);
});

export interface MeshResult {
  /** Plohe: prvo pune, zatim one s izrezima. */
  solid: Uint32Array<ArrayBuffer>;
  /** Broj ploha u solid koje ne trebaju alfa provjeru. */
  opaqueQuads: number;
  liquid: Uint32Array<ArrayBuffer>;
  /** Raspon stvarne geometrije po visini; min > max kad je mreža prazna. */
  minY: number;
  maxY: number;
  /** Svjetlo srednjeg chunka (nebo << 4 | blokovi); null znači posvuda puno nebo. */
  light: Uint8Array<ArrayBuffer> | null;
  /** Otisak svjetla uz rubove -X, +X, -Z, +Z, za odluku treba li osvježiti susjede. */
  border: Uint32Array<ArrayBuffer>;
}

const cornerAo = (A: number, c: number): number => (A >>> (8 + c * 2)) & 3;
const cornerSky = (A: number, K: number, c: number): number => (c === 3 ? K & 31 : (A >>> (16 + c * 5)) & 31);
const cornerGlow = (K: number, c: number): number => (K >>> (5 + c * 5)) & 31;
const cornerWeight = (A: number, K: number, c: number): number => cornerAo(A, c) * 6 + cornerSky(A, K, c) + cornerGlow(K, c);

/** Smije li se ploha produljiti duž osi: vrijednosti uglova moraju biti stalne u tom smjeru. */
function flat(A: number, K: number, alongA: boolean): boolean {
  const p = alongA ? 1 : 2, q = alongA ? 2 : 1;
  return cornerAo(A, 0) === cornerAo(A, p) && cornerAo(A, q) === cornerAo(A, 3)
    && cornerSky(A, K, 0) === cornerSky(A, K, p) && cornerSky(A, K, q) === cornerSky(A, K, 3)
    && cornerGlow(K, 0) === cornerGlow(K, p) && cornerGlow(K, q) === cornerGlow(K, 3);
}

class QuadBuffer {
  data = new Uint32Array(4096 * WORDS_PER_QUAD);
  length = 0;

  reserve(): number {
    const at = this.length;
    this.length += WORDS_PER_QUAD;
    if (this.length > this.data.length) {
      const bigger = new Uint32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    return at;
  }
}

/** Izrađuje svjetlo i mrežu srednjeg chunka. Međuspremnici se ponovno koriste između poslova. */
export class ChunkMesher {
  readonly blocks = new Uint8Array(VSIZE);
  readonly light = new LightEngine();
  private readonly opaque = new QuadBuffer();
  private readonly cutout = new QuadBuffer();
  private readonly liquid = new QuadBuffer();
  private readonly keyA = new Uint32Array(CHUNK_SIZE * CHUNK_HEIGHT);
  private readonly keyB = new Uint32Array(CHUNK_SIZE * CHUNK_HEIGHT);
  private readonly range: YRange = { min: 0, max: 0 };
  private readonly ao = new Uint8Array(4);
  private readonly sky = new Uint8Array(4);
  private readonly glow = new Uint8Array(4);
  private minY = 0;
  private maxY = 0;

  build(input: Uint8Array): MeshResult {
    this.opaque.length = this.cutout.length = this.liquid.length = 0;
    this.minY = CHUNK_HEIGHT;
    this.maxY = -1;
    const range = occupiedRange(input, 0, 9, this.range);
    if (range.max < 0) return this.finish(null);
    assembleVolume(input, this.blocks);
    this.light.compute(this.blocks, range);
    occupiedRange(input, 4, 5, range);
    if (range.max >= 0) {
      for (let dir = 0; dir < 6; dir++) this.faces(dir, range);
      this.crosses(range);
    }
    return this.finish(this.exportLight());
  }

  // -------------------------------------------------------------- Kocke

  private faces(dir: number, range: YRange): void {
    const f = FACES[dir]!;
    const stride = [1, VAREA, VW] as const;
    const step = stride[f.axis]! * f.sign, sa = stride[f.a]!, sb = stride[f.b]!;
    const vertical = f.axis === 1;
    const n0 = vertical ? range.min : 0, n1 = vertical ? range.max : CHUNK_SIZE - 1;
    const b0 = vertical ? 0 : range.min, b1 = vertical ? CHUNK_SIZE - 1 : range.max;
    const { blocks, keyA, keyB } = this;
    const base = vIndex(0, 0, 0);
    for (let n = n0; n <= n1; n++) {
      let any = false;
      for (let b = b0; b <= b1; b++) {
        const row = base + n * stride[f.axis]! + b * sb;
        for (let a = 0; a < CHUNK_SIZE; a++) {
          const i = row + a * sa, id = blocks[i]!, m = a + b * CHUNK_SIZE;
          keyA[m] = 0;
          if (id === 0) continue;
          const kind = CLASS[id]!;
          if (kind === CROSS) continue;
          const other = blocks[i + step]!;
          if (OCCLUDES[other]) continue;
          if (kind !== SOLID && (kind === LEAF ? CLASS[other] === LEAF : other === id)) continue;
          this.sample(i + step, sa, sb);
          const { ao, sky, glow } = this;
          keyA[m] = (id | (ao[0]! << 8) | (ao[1]! << 10) | (ao[2]! << 12) | (ao[3]! << 14) | (sky[0]! << 16) | (sky[1]! << 21) | (sky[2]! << 26)) >>> 0;
          keyB[m] = sky[3]! | (glow[0]! << 5) | (glow[1]! << 10) | (glow[2]! << 15) | (glow[3]! << 20)
            | (kind === LIQUID && blocks[i + VAREA] !== id ? 1 << 25 : 0);
          any = true;
        }
      }
      if (any) this.greedy(dir, n, b0, b1);
    }
  }

  /** Zasjenjenje i svjetlo četiriju uglova iz ćelija ispred stranice; ugao = a + 2b. */
  private sample(front: number, sa: number, sb: number): void {
    const { blocks, ao, sky, glow } = this;
    const S = this.light.sky, L = this.light.block;
    const s0 = S[front]!, l0 = L[front]!;
    for (let c = 0; c < 4; c++) {
      const da = c & 1 ? sa : -sa, db = c & 2 ? sb : -sb;
      const ia = front + da, ib = front + db, ic = ia + db;
      const oa = OCCLUDES[blocks[ia]!]!, ob = OCCLUDES[blocks[ib]!]!, oc = OCCLUDES[blocks[ic]!]!;
      let s = s0, l = l0, n = 1;
      if (!oa) { s += S[ia]!; l += L[ia]!; n++; }
      if (!ob) { s += S[ib]!; l += L[ib]!; n++; }
      // Ugao iza dva puna bloka ne vidi dijagonalu; inače bi svjetlo curilo kroz zid.
      if (!oc && !(oa && ob)) { s += S[ic]!; l += L[ic]!; n++; }
      const ha = SHADES[blocks[ia]!]!, hb = SHADES[blocks[ib]!]!;
      ao[c] = ha && hb ? 0 : 3 - ha - hb - SHADES[blocks[ic]!]!;
      sky[c] = Math.round((s * 2) / n);
      glow[c] = Math.round((l * 2) / n);
    }
  }

  private greedy(dir: number, n: number, b0: number, b1: number): void {
    const { keyA, keyB } = this;
    for (let b = b0; b <= b1; b++)
      for (let a = 0; a < CHUNK_SIZE; ) {
        const m = a + b * CHUNK_SIZE, A = keyA[m]!;
        if (A === 0) { a++; continue; }
        const K = keyB[m]!;
        let w = 1, h = 1;
        if (flat(A, K, true)) while (a + w < CHUNK_SIZE && keyA[m + w] === A && keyB[m + w] === K) w++;
        if (flat(A, K, false))
          grow: while (b + h <= b1) {
            const r = m + h * CHUNK_SIZE;
            for (let k = 0; k < w; k++) if (keyA[r + k] !== A || keyB[r + k] !== K) break grow;
            h++;
          }
        for (let j = 0; j < h; j++) keyA.fill(0, m + j * CHUNK_SIZE, m + j * CHUNK_SIZE + w);
        this.emitFace(dir, n, a, b, w, h, A, K);
        a += w;
      }
  }

  private emitFace(dir: number, n: number, a: number, b: number, w: number, h: number, A: number, K: number): void {
    const f = FACES[dir]!, id = A & 255, kind = CLASS[id]!;
    const layer = BLOCK_LAYERS[id * 3 + (dir === 2 ? 0 : dir === 3 ? 2 : 1)]!;
    const lowered = (K >>> 25) & 1;
    const buf = kind === SOLID ? this.opaque : kind === LIQUID ? this.liquid : this.cutout;
    const at = buf.reserve();
    const level = (n + (f.sign > 0 ? 1 : 0)) * UNITS - (lowered && dir === 2 ? UNITS - WATER_TOP : 0);
    const corners = CORNERS[dir]!;
    // Dijagonala spaja svjetliji par, inače zasjenjenje ovisi o okretanju plohe.
    const turn = cornerWeight(A, K, corners[0]!) + cornerWeight(A, K, corners[2]!)
      < cornerWeight(A, K, corners[1]!) + cornerWeight(A, K, corners[3]!) ? 1 : 0;
    for (let k = 0; k < 4; k++) {
      const q = (k + turn) & 3, c = corners[q]!;
      const pa = (a + (c & 1 ? w : 0)) * UNITS;
      let pb = (b + (c & 2 ? h : 0)) * UNITS;
      if (lowered && f.b === 1 && c & 2) pb -= UNITS - WATER_TOP;
      const x = f.axis === 0 ? level : pa;
      const y = f.axis === 1 ? level : pb;
      const z = f.axis === 2 ? level : f.axis === 0 ? pa : pb;
      buf.data[at + k * 2] = packA(x, y, z, dir);
      buf.data[at + k * 2 + 1] = packB(layer, q === 2 || q === 3 ? w : 0, q === 1 || q === 2 ? h : 0, cornerAo(A, c), cornerSky(A, K, c), cornerGlow(K, c), 0);
      this.grow(y);
    }
    if (kind === LEAF) this.emitBack(at);
  }

  /** Naličje lišća: kroz izreze se vidi unutrašnjost krošnje, a ne nebo. */
  private emitBack(at: number): void {
    const to = this.cutout.reserve(), d = this.cutout.data;
    for (let k = 0; k < 4; k++) {
      const from = at + (3 - k) * 2;
      const b = d[from + 1]!, ao = (b >>> 19) & 3;
      d[to + k * 2] = d[from]!;
      d[to + k * 2 + 1] = ((b & ~(3 << 19)) | (Math.max(0, ao - 2) << 19)) >>> 0;
    }
  }

  private grow(y: number): void {
    if (y / UNITS < this.minY) this.minY = Math.floor(y / UNITS);
    if (y / UNITS > this.maxY) this.maxY = Math.ceil(y / UNITS);
  }

  // -------------------------------------------------------------- Biljke

  private crosses(range: YRange): void {
    const { blocks } = this;
    for (let y = range.min; y <= range.max; y++)
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const row = vIndex(0, y, z);
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const id = blocks[row + x]!;
          if (id !== 0 && CLASS[id] === CROSS) this.cross(id, x, y, z, row + x);
        }
      }
  }

  private cross(id: number, x: number, y: number, z: number, i: number): void {
    const layer = BLOCK_LAYERS[id * 3 + 1]!;
    const sky = this.light.sky[i]! * 2, glow = this.light.block[i]! * 2;
    // Mali pomak lomi pravilnu mrežu; ovisi o položaju pa se ne mijenja pri ponovnoj izradi.
    const h = hash3(77, x, y, z);
    const ox = x * UNITS + ((h & 3) + 1), oz = z * UNITS + (((h >>> 2) & 3) + 1), size = 11;
    const y0 = y * UNITS, y1 = y0 + UNITS;
    for (let k = 0; k < 4; k++) {
      const flip = k & 1, second = k >> 1;
      const xa = flip ? ox + size : ox, xb = flip ? ox : ox + size;
      const za = second === flip ? oz : oz + size, zb = second === flip ? oz + size : oz;
      const at = this.cutout.reserve(), d = this.cutout.data;
      d[at] = packA(xa, y1, za, DIR_CROSS); d[at + 1] = packB(layer, 0, 0, 3, sky, glow, 1);
      d[at + 2] = packA(xa, y0, za, DIR_CROSS); d[at + 3] = packB(layer, 0, 1, 2, sky, glow, 0);
      d[at + 4] = packA(xb, y0, zb, DIR_CROSS); d[at + 5] = packB(layer, 1, 1, 2, sky, glow, 0);
      d[at + 6] = packA(xb, y1, zb, DIR_CROSS); d[at + 7] = packB(layer, 1, 0, 3, sky, glow, 1);
    }
    this.grow(y0);
    this.grow(y1);
  }

  // -------------------------------------------------------------- Izlaz

  private exportLight(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(CHUNK_VOLUME);
    const S = this.light.sky, L = this.light.block;
    for (let y = 0; y < CHUNK_HEIGHT; y++)
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const v = vIndex(0, y, z), o = z * CHUNK_SIZE + y * CHUNK_AREA;
        for (let x = 0; x < CHUNK_SIZE; x++) out[o + x] = (S[v + x]! << 4) | L[v + x]!;
      }
    return out;
  }

  private finish(light: Uint8Array<ArrayBuffer> | null): MeshResult {
    const { opaque, cutout, liquid } = this;
    const solid = new Uint32Array(opaque.length + cutout.length);
    solid.set(opaque.data.subarray(0, opaque.length));
    solid.set(cutout.data.subarray(0, cutout.length), opaque.length);
    return {
      solid,
      opaqueQuads: opaque.length / WORDS_PER_QUAD,
      liquid: liquid.data.slice(0, liquid.length),
      minY: this.minY,
      maxY: this.maxY,
      light,
      border: borderHash(light),
    };
  }
}

/** FNV otisak svjetla po rubu; cijeli chunk bez svjetla (null) isto je što i puno nebo. */
function borderHash(light: Uint8Array | null): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(4);
  const last = CHUNK_SIZE - 1;
  for (let s = 0; s < 4; s++) {
    const start = s === 1 ? last : s === 3 ? last * CHUNK_SIZE : 0, step = s < 2 ? CHUNK_SIZE : 1;
    let h = 0x811c9dc5;
    for (let y = 0; y < CHUNK_HEIGHT; y++)
      for (let k = 0; k < CHUNK_SIZE; k++) h = Math.imul(h ^ (light ? light[start + k * step + y * CHUNK_AREA]! : MAX_LIGHT << 4), 0x01000193);
    out[s] = h;
  }
  return out;
}

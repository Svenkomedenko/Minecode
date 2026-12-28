import {
  ClampToEdgeWrapping, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter,
  NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, RGFormat, UnsignedByteType, type Vector3,
} from 'three';
import type { IMountain } from '../shared/contracts';
import type { MogulField } from '../shared/mountain-types';
import { mulberry32 } from './random';

export const HALF = 1536;
/** Mreža kontrolnih točaka (3 m) i dvostruko gušća mreža visina (1,5 m). */
export const N3 = 1025;
export const N15 = 2049;

/** Vraća nit izvođenja pregledniku kako učitavanje ne bi zamrznulo traku napretka. */
export function breathe(): Promise<void> {
  return new Promise((r) => { setTimeout(r, 0); });
}

/** Kubni B-spline izračunat točno u čvorovima i polovištima; odvojivo po osima. */
export function upsampleHeights(ctrl: Float32Array): Float32Array {
  const tmp = new Float32Array(N3 * N15);
  const out = new Float32Array(N15 * N15);
  const pick = (i: number): number => (i < 0 ? 0 : i > N3 - 1 ? N3 - 1 : i);
  for (let i = 0; i < N15; i++) {
    const b = i >> 1;
    const odd = (i & 1) === 1;
    const i0 = pick(b - 1), i1 = b, i2 = pick(b + 1), i3 = pick(b + 2);
    for (let z = 0; z < N3; z++) {
      const r = z * N3;
      const p0 = ctrl[r + i0] as number, p1 = ctrl[r + i1] as number, p2 = ctrl[r + i2] as number;
      tmp[z * N15 + i] = odd
        ? (p0 + 23 * p1 + 23 * p2 + (ctrl[r + i3] as number)) / 48
        : (p0 + 4 * p1 + p2) / 6;
    }
  }
  for (let j = 0; j < N15; j++) {
    const b = j >> 1;
    const odd = (j & 1) === 1;
    const r0 = pick(b - 1) * N15, r1 = b * N15, r2 = pick(b + 1) * N15, r3 = pick(b + 2) * N15;
    const o = j * N15;
    for (let x = 0; x < N15; x++) {
      const p0 = tmp[r0 + x] as number, p1 = tmp[r1 + x] as number, p2 = tmp[r2 + x] as number;
      out[o + x] = odd ? (p0 + 23 * p1 + 23 * p2 + (tmp[r3 + x] as number)) / 48 : (p0 + 4 * p1 + p2) / 6;
    }
  }
  return out;
}

/** Grbe nisu u kontrolnoj mreži pa se visina unutar njihovih elipsa uzima izravno od planine. */
function applyMoguls(h: Float32Array, m: IMountain, fields: readonly MogulField[]): void {
  for (const f of fields) {
    const r = Math.max(f.rx, f.rz) * 1.25 + 3;
    const x0 = Math.max(0, Math.floor((f.x - r + HALF) / 1.5)), x1 = Math.min(N15 - 1, Math.ceil((f.x + r + HALF) / 1.5));
    const z0 = Math.max(0, Math.floor((f.z - r + HALF) / 1.5)), z1 = Math.min(N15 - 1, Math.ceil((f.z + r + HALF) / 1.5));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) h[j * N15 + i] = m.terrainHeight(i * 1.5 - HALF, j * 1.5 - HALF);
  }
}

function boxBlur(src: Float32Array, n: number, r: number): Float32Array {
  const tmp = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  const w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const a = pass === 0 ? src : tmp;
    const b = pass === 0 ? tmp : out;
    const step = pass === 0 ? 1 : n;
    const row = pass === 0 ? n : 1;
    for (let k = 0; k < n; k++) {
      const o = k * row;
      let sum = (a[o] as number) * (r + 1);
      for (let i = 1; i <= r; i++) sum += a[o + Math.min(n - 1, i) * step] as number;
      for (let i = 0; i < n; i++) {
        b[o + i * step] = sum * w;
        sum += (a[o + Math.min(n - 1, i + r + 1) * step] as number) - (a[o + Math.max(0, i - r) * step] as number);
      }
    }
  }
  return out;
}

export interface TerrainMaps {
  heights: Float32Array;
  heightTex: DataTexture; normalTex: DataTexture; maskTex: DataTexture; lateralTex: DataTexture; auxTex: DataTexture;
  /** Visine tla i tla s krošnjama na mreži od 3 m, za izračun sjena. */
  ground: Float32Array; canopy: Float32Array;
  /** Jačina reflektora i smjer, na 3 m; koristi se i za svjetlo skijaša. */
  flood: Float32Array;
  dispose(): void;
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export async function buildTerrainMaps(m: IMountain, treeHeights: readonly number[]): Promise<TerrainMaps> {
  const raw = m.raw;
  const heights = upsampleHeights(raw.heights);
  applyMoguls(heights, m, m.data.moguls);
  await breathe();

  const heightTex = new DataTexture(heights, N15, N15, RedFormat, FloatType);
  heightTex.minFilter = heightTex.magFilter = NearestFilter;
  heightTex.needsUpdate = true;

  // Normale i sitna okluzija udubina (grbe, jarci)
  const nrm = new Uint8Array(N15 * N15 * 4);
  for (let j = 0; j < N15; j++) {
    const up = Math.max(0, j - 1) * N15, dn = Math.min(N15 - 1, j + 1) * N15, o = j * N15;
    for (let i = 0; i < N15; i++) {
      const l = heights[o + Math.max(0, i - 1)] as number, r = heights[o + Math.min(N15 - 1, i + 1)] as number;
      const u = heights[up + i] as number, d = heights[dn + i] as number;
      const gx = (l - r) / 3, gz = (u - d) / 3;
      const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
      const lap = l + r + u + d - 4 * (heights[o + i] as number);
      const k = (o + i) * 4;
      nrm[k] = gx * inv * 127.5 + 127.5 + 0.5;
      nrm[k + 1] = gz * inv * 127.5 + 127.5 + 0.5;
      nrm[k + 2] = clamp(1 - lap * 0.55, 0.62, 1) * 255;
      nrm[k + 3] = 255;
    }
    if (j % 512 === 511) await breathe();
  }
  const normalTex = new DataTexture(nrm, N15, N15, RGBAFormat, UnsignedByteType);
  normalTex.minFilter = LinearMipmapLinearFilter;
  normalTex.magFilter = LinearFilter;
  normalTex.generateMipmaps = true;
  normalTex.anisotropy = 4;
  normalTex.needsUpdate = true;
  await breathe();

  const cells = N3 * N3;
  const mask = new Uint8Array(cells * 4);
  const lat = new Float32Array(cells);
  const ground = new Float32Array(cells);
  const forest = new Float32Array(cells);
  for (let j = 0; j < N3; j++) {
    for (let i = 0; i < N3; i++) {
      const k = j * N3 + i;
      mask[k * 4] = raw.sdf[k] as number;
      mask[k * 4 + 1] = raw.ice[k] as number;
      mask[k * 4 + 2] = raw.rock[k] as number;
      mask[k * 4 + 3] = raw.forest[k] as number;
      lat[k] = (raw.lateral[k] as number) / 100;
      ground[k] = heights[j * 2 * N15 + i * 2] as number;
      forest[k] = (raw.forest[k] as number) / 255;
    }
  }
  const maskTex = new DataTexture(mask, N3, N3, RGBAFormat, UnsignedByteType);
  maskTex.minFilter = LinearMipmapLinearFilter;
  maskTex.magFilter = LinearFilter;
  maskTex.generateMipmaps = true;
  maskTex.anisotropy = 2;
  maskTex.needsUpdate = true;
  const lateralTex = new DataTexture(lat, N3, N3, RedFormat, FloatType);
  lateralTex.minFilter = lateralTex.magFilter = NearestFilter;
  lateralTex.needsUpdate = true;
  await breathe();

  const canopy = stampTrees(ground, raw.trees, treeHeights);
  const small = boxBlur(ground, N3, 5);
  const large = boxBlur(ground, N3, 24);
  const shade = boxBlur(forest, N3, 2);
  await breathe();
  const flood = bakeFlood(m, ground);
  const aux = new Uint8Array(cells * 4);
  for (let k = 0; k < cells; k++) {
    const h = ground[k] as number;
    const occ = clamp(((small[k] as number) - h) * 0.045, -0.02, 0.22) + clamp(((large[k] as number) - h) * 0.012, 0, 0.28);
    aux[k * 4] = Math.sqrt(clamp(flood[k * 3] as number, 0, 1)) * 255;
    aux[k * 4 + 1] = (flood[k * 3 + 1] as number) * 127 + 128;
    aux[k * 4 + 2] = (flood[k * 3 + 2] as number) * 127 + 128;
    aux[k * 4 + 3] = clamp(1 - occ, 0.45, 1) * (1 - 0.42 * (shade[k] as number)) * 255;
  }
  const auxTex = new DataTexture(aux, N3, N3, RGBAFormat, UnsignedByteType);
  auxTex.minFilter = LinearMipmapLinearFilter;
  auxTex.magFilter = LinearFilter;
  auxTex.generateMipmaps = true;
  auxTex.needsUpdate = true;

  return {
    heights, heightTex, normalTex, maskTex, lateralTex, auxTex, ground, canopy, flood,
    dispose() { for (const t of [heightTex, normalTex, maskTex, lateralTex, auxTex]) t.dispose(); },
  };
}

/** Svako stablo diže „krov“ u mreži sjena: stožac od vrha prema rubu krošnje. */
function stampTrees(ground: Float32Array, trees: Float32Array, heights: readonly number[]): Float32Array {
  const out = ground.slice();
  for (let t = 0; t < trees.length; t += 6) {
    const s = trees[t + 3] as number;
    const h = (heights[(trees[t + 2] as number) | 0] ?? 11) * s;
    const gx = ((trees[t] as number) + HALF) / 3, gz = ((trees[t + 1] as number) + HALF) / 3;
    const r = Math.max(1.15, h * 0.055);
    for (let j = Math.max(0, Math.ceil(gz - r)); j <= Math.min(N3 - 1, gz + r); j++) {
      for (let i = Math.max(0, Math.ceil(gx - r)); i <= Math.min(N3 - 1, gx + r); i++) {
        const d = Math.hypot(i - gx, j - gz) / r;
        const k = j * N3 + i;
        const y = (ground[k] as number) + h * (1 - d * 0.75);
        if (d < 1 && y > (out[k] as number)) out[k] = y;
      }
    }
  }
  return out;
}

const LAMP_HEIGHT = 9;
const LAMP_RANGE = 62;

function bakeFlood(m: IMountain, ground: Float32Array): Float32Array {
  const out = new Float32Array(N3 * N3 * 3);
  const cells = Math.ceil(LAMP_RANGE / 3);
  for (const p of m.data.props) {
    if (p.kind !== 'floodlight') continue;
    const y = p.y + LAMP_HEIGHT * p.scale;
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    const ci = Math.round((p.x + HALF) / 3), cj = Math.round((p.z + HALF) / 3);
    for (let j = Math.max(0, cj - cells); j <= Math.min(N3 - 1, cj + cells); j++) {
      for (let i = Math.max(0, ci - cells); i <= Math.min(N3 - 1, ci + cells); i++) {
        const k = j * N3 + i;
        const dx = p.x - (i * 3 - HALF), dz = p.z - (j * 3 - HALF), dy = y - (ground[k] as number);
        const d2 = dx * dx + dy * dy + dz * dz;
        const d = Math.sqrt(d2);
        if (d > LAMP_RANGE) continue;
        const flat = Math.hypot(dx, dz) + 1e-3;
        // Snop je usmjeren niz `heading`, ali i iza stupa ostaje slabo raspršeno svjetlo.
        const aim = clamp(((-dx * fx - dz * fz) / flat) * 0.75 + 0.55, 0.12, 1);
        const w = 1 - (d / LAMP_RANGE) ** 2;
        const e = (175 / (d2 + 120)) * w * w * aim;
        out[k * 3] = (out[k * 3] as number) + e;
        out[k * 3 + 1] = (out[k * 3 + 1] as number) + (e * dx) / d;
        out[k * 3 + 2] = (out[k * 3 + 2] as number) + (e * dz) / d;
      }
    }
  }
  for (let k = 0; k < out.length; k += 3) {
    const e = out[k] as number;
    if (e <= 0) continue;
    out[k + 1] = (out[k + 1] as number) / e;
    out[k + 2] = (out[k + 2] as number) / e;
    out[k] = 1 - Math.exp(-e * 1.25);
  }
  return out;
}

/**
 * Karta sjena za jedan smjer sunca: za svaku točku visina ispod koje je sve u sjeni, zapisana
 * relativno prema tlu. Obilazak ide od sunca pa je dovoljan jedan prolaz po mreži.
 */
export function sweepShadow(ground: Float32Array, caster: Float32Array, n: number, cell: number, dir: Vector3, out: Float32Array): void {
  const flat = Math.hypot(dir.x, dir.z);
  const major = Math.abs(dir.x) >= Math.abs(dir.z);
  const dMaj = major ? dir.x : dir.z, dMin = major ? dir.z : dir.x;
  const toSun = dMaj > 0 ? 1 : -1;
  const slope = dMin / Math.abs(dMaj);
  const drop = (cell * (flat / Math.abs(dMaj)) * dir.y) / Math.max(flat, 1e-4);
  const sMaj = major ? 1 : n, sMin = major ? n : 1;
  const line = new Float32Array(n);
  const next = new Float32Array(n);
  let first = true;
  for (let a = toSun > 0 ? n - 1 : 0; a >= 0 && a < n; a -= toSun) {
    for (let b = 0; b < n; b++) {
      const k = a * sMaj + b * sMin;
      const g = ground[k] as number;
      let s = -1e4;
      if (!first) {
        const q = b + slope;
        if (q >= 0 && q <= n - 1) {
          const q0 = Math.floor(q), f = q - q0;
          s = (line[q0] as number) * (1 - f) + (line[Math.min(n - 1, q0 + 1)] as number) * f - drop;
        }
      }
      out[k] = Math.max(-20, s - g);
      const c = caster[k] as number;
      next[b] = c > s ? c : s;
    }
    line.set(next);
    first = false;
  }
}

/** Par karata sjena koje se pri promjeni uvjeta pretapaju jedna u drugu. */
export class ShadeMaps {
  readonly a: DataTexture;
  readonly b: DataTexture;
  /** Vrijednosti trenutačnog cilja, za svjetlo na skijašima. */
  readonly rel = new Float32Array(N3 * N3);
  private readonly relCanopy = new Float32Array(N3 * N3);

  constructor(private readonly ground: Float32Array, private readonly canopy: Float32Array) {
    this.a = ShadeMaps.make();
    this.b = ShadeMaps.make();
  }

  private static make(): DataTexture {
    const t = new DataTexture(new Uint16Array(N3 * N3 * 2), N3, N3, RGFormat, HalfFloatType);
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    return t;
  }

  /** Trenutačni cilj postaje polazište, a `b` dobiva sjene za novi smjer. */
  retarget(dir: Vector3): void {
    (this.a.image.data as Uint16Array).set(this.b.image.data as Uint16Array);
    this.a.needsUpdate = true;
    sweepShadow(this.ground, this.ground, N3, 3, dir, this.rel);
    sweepShadow(this.ground, this.canopy, N3, 3, dir, this.relCanopy);
    const d = this.b.image.data as Uint16Array;
    for (let k = 0; k < this.rel.length; k++) {
      d[k * 2] = DataUtils.toHalfFloat(this.rel[k] as number);
      d[k * 2 + 1] = DataUtils.toHalfFloat(this.relCanopy[k] as number);
    }
    this.b.needsUpdate = true;
  }

  dispose(): void { this.a.dispose(); this.b.dispose(); }
}

function repeating(data: Uint8Array, n: number): DataTexture {
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Ploča šuma koja se ponavlja: RG normala, B visina (fbm), A sitno zrno. */
export function buildNoise(n = 512): DataTexture {
  const h = new Float32Array(n * n);
  const rnd = mulberry32(7741);
  let amp = 1;
  let total = 0;
  for (let cells = 4; cells <= 128; cells *= 2) {
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
    const k = cells / n;
    for (let y = 0; y < n; y++) {
      const fy = y * k, y0 = fy | 0;
      let ty = fy - y0;
      ty = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
      const r0 = y0 * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < n; x++) {
        const fx = x * k, x0 = fx | 0, x1 = (x0 + 1) % cells;
        let tx = fx - x0;
        tx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
        const a = (lattice[r0 + x0] as number) * (1 - tx) + (lattice[r0 + x1] as number) * tx;
        const b = (lattice[r1 + x0] as number) * (1 - tx) + (lattice[r1 + x1] as number) * tx;
        h[y * n + x] = (h[y * n + x] as number) + (a * (1 - ty) + b * ty) * amp;
      }
    }
    total += amp;
    amp *= 0.52;
  }
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const gx = ((h[y * n + ((x + n - 1) % n)] as number) - (h[y * n + ((x + 1) % n)] as number)) * 9;
      const gy = ((h[((y + n - 1) % n) * n + x] as number) - (h[((y + 1) % n) * n + x] as number)) * 9;
      out[k * 4] = clamp(gx * 127.5 + 127.5, 0, 255);
      out[k * 4 + 1] = clamp(gy * 127.5 + 127.5, 0, 255);
      out[k * 4 + 2] = clamp((((h[k] as number) / total - 0.5) * 1.6 + 0.5) * 255, 0, 255);
      out[k * 4 + 3] = rnd() * 255;
    }
  }
  return repeating(out, n);
}

/** Ploča 24x24 m s tragovima prijašnjih skijaša: RG normala, B zasjenjenje. */
export function buildOldTracks(n = 1024): DataTexture {
  const h = new Float32Array(n * n);
  const rnd = mulberry32(90210);
  const px = n / 24;
  const stamp = (x: number, y: number, depth: number, radius: number): void => {
    const r = Math.ceil(radius);
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const d = Math.hypot(cx + i - x, cy + j - y) / radius;
        if (d >= 1) continue;
        const k = ((((cy + j) % n) + n) % n) * n + ((((cx + i) % n) + n) % n);
        const v = -depth * (1 - d * d);
        if (v < (h[k] as number)) h[k] = v;
      }
    }
  };
  for (let t = 0; t < 46; t++) {
    let x = rnd() * n, y = rnd() * n;
    // Tragovi uglavnom idu niz planinu (+Z), uz zavoje na obje strane.
    let a = (rnd() - 0.5) * 1.5;
    const bend = (rnd() - 0.5) * 0.022;
    const len = (7 + rnd() * 16) * px;
    const gap = (0.14 + rnd() * 0.16) * px;
    const skid = rnd() < 0.3;
    const depth = 0.35 + rnd() * 0.65;
    for (let s = 0; s < len; s += 1) {
      const fade = Math.min(1, s / 60, (len - s) / 60);
      const nx = Math.cos(a), ny = -Math.sin(a);
      for (const side of [-1, 1]) stamp(x + nx * gap * side, y + ny * gap * side, depth * fade * (skid ? 0.55 : 1), skid ? 4.6 : 2.1);
      x += Math.sin(a);
      y += Math.cos(a);
      a += (bend / px) * 24 * 0.12;
    }
  }
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const gx = ((h[y * n + ((x + n - 1) % n)] as number) - (h[y * n + ((x + 1) % n)] as number)) * 0.62;
      const gy = ((h[((y + n - 1) % n) * n + x] as number) - (h[((y + 1) % n) * n + x] as number)) * 0.62;
      out[k * 4] = clamp(gx * 127.5 + 127.5, 0, 255);
      out[k * 4 + 1] = clamp(gy * 127.5 + 127.5, 0, 255);
      out[k * 4 + 2] = (1 + (h[k] as number)) * 255;
      out[k * 4 + 3] = 255;
    }
  }
  return repeating(out, n);
}

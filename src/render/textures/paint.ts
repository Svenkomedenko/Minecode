import { hash3, mulberry32, type Rng } from '../../shared';

export type Rgb = readonly [number, number, number];
export type Shade = (x: number, y: number) => number;

export const SIZE = 32;

export function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const mod = (v: number, m: number): number => ((v % m) + m) % m;

/** Glatki šum na rešetki koja se ponavlja s periodom px, py. */
function lattice(seed: number, x: number, y: number, px: number, py: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number): number => hash3(seed, mod(i, px), mod(j, py), 7) / 4294967296;
  const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Meke mrlje koje se ponavljaju preko ruba pločice. */
export const blotches = (seed: number, freq: number): Shade => (x, y) => {
  const k = freq / SIZE;
  return lattice(seed, x * k, y * k, freq, freq) * 0.68 + lattice(seed + 1, x * k * 2, y * k * 2, freq * 2, freq * 2) * 0.32;
};

/**
 * Potezi vjetra: šum razvučen duž dijagonale. Cjelobrojni nagibi (x+y, x-y)
 * jamče da se i kosi uzorak neprimjetno nastavlja na susjednu pločicu.
 */
export const wind = (seed: number, along: number, across: number, bend = 0.6): Shade => {
  const warp = blotches(seed + 9, 2);
  return (x, y) => {
    const p = ((x + y) / SIZE) * along;
    const q = ((x - y) / SIZE) * across + (warp(x, y) - 0.5) * bend * 2;
    return lattice(seed, p, q, along, across) * 0.7 + lattice(seed + 3, p * 2, q * 2, along * 2, across * 2) * 0.3;
  };
};

/** Najkraći pomak na torusu. */
const wrapDelta = (d: number): number => d - SIZE * Math.round(d / SIZE);

export interface Cells {
  /** Udaljenost do najbližeg brida ćelije u pikselima. */
  edge: number;
  /** 0..1, stalno unutar ćelije. */
  id: number;
  /** Smjer od središta ćelije, za kose plohe. */
  dx: number;
  dy: number;
}

/** Voronoijeve plohe na torusu, za kamen i led. */
export function facets(seed: number, count: number): (x: number, y: number) => Cells {
  const r = mulberry32(seed);
  const pts: [number, number, number][] = [];
  // Najbolji od nekoliko kandidata daje ravnomjerne plohe.
  for (let i = 0; i < count; i++) {
    let best: [number, number, number] = [0, 0, 0];
    let bestD = -1;
    for (let k = 0; k < 12; k++) {
      const c: [number, number, number] = [r() * SIZE, r() * SIZE, r()];
      let d = Infinity;
      for (const p of pts) d = Math.min(d, Math.hypot(wrapDelta(c[0] - p[0]), wrapDelta(c[1] - p[1])));
      if (d > bestD) { bestD = d; best = c; }
    }
    pts.push(best);
  }
  return (x, y) => {
    let d1 = Infinity, d2 = Infinity, a = pts[0]!, ax = 0, ay = 0, bx = 0, by = 0;
    for (const p of pts) {
      const dx = wrapDelta(x - p[0]), dy = wrapDelta(y - p[1]);
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; bx = ax; by = ay; d1 = d; a = p; ax = dx; ay = dy; }
      else if (d < d2) { d2 = d; bx = dx; by = dy; }
    }
    const sep = Math.hypot(ax - bx, ay - by) || 1;
    return { edge: (d2 - d1) / (2 * sep), id: a[2], dx: ax / 8, dy: ay / 8 };
  };
}

export interface StrokeStyle {
  width: number;
  color: Rgb;
  /** Neprozirnost poteza 0..1. */
  alpha?: number;
  /** Suženje prema kraju: 0 = jednaka širina, 1 = šiljak na oba kraja. */
  taper?: number;
  /** Piše i neprozirnost pločice, za biljke i lišće. */
  cut?: boolean;
  /** Potez se nastavlja s druge strane ruba. */
  wrap?: boolean;
}

/** Platno pločice s mekim kistom; sve boje su sRGB 0..255. */
export class Tile {
  private readonly c = new Float32Array(SIZE * SIZE * 3);
  private readonly a = new Float32Array(SIZE * SIZE).fill(1);
  readonly rng: Rng;

  constructor(readonly seed: number) {
    this.rng = mulberry32(seed);
  }

  /** Prazna, prozirna pločica; boja popunjava rub da mipmape ne potamne. */
  clear(color: Rgb): this {
    this.each(() => color);
    this.a.fill(0);
    return this;
  }

  each(f: (x: number, y: number, i: number) => Rgb): this {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const i = (x + y * SIZE) * 3;
        const v = f(x + 0.5, y + 0.5, i);
        this.c[i] = v[0]; this.c[i + 1] = v[1]; this.c[i + 2] = v[2];
      }
    return this;
  }

  /** Slikarske plohe: vrijednost šuma bira ton iz ljestvice, s mekim prijelazom između tonova. */
  tones(ramp: readonly Rgb[], shade: Shade, softness = 0.35): this {
    const n = ramp.length;
    return this.each((x, y) => {
      const v = clamp01(shade(x, y)) * (n - 1);
      const k = Math.min(n - 2, Math.floor(v));
      return mix(ramp[k]!, ramp[k + 1]!, smooth(0.5 - softness, 0.5 + softness, v - k));
    });
  }

  /** Trenutačna boja na pomaku koji daje each(). */
  at(i: number): Rgb {
    return [this.c[i]!, this.c[i + 1]!, this.c[i + 2]!];
  }

  blend(color: Rgb, mask: Shade, cut = false): this {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const m = clamp01(mask(x + 0.5, y + 0.5));
        if (m > 0) this.put(x + y * SIZE, color, m, cut);
      }
    return this;
  }

  private put(p: number, color: Rgb, m: number, cut: boolean): void {
    const i = p * 3;
    // Na praznoj podlozi boja se upisuje cijela, inače bi rub povukao boju pozadine.
    const t = cut ? Math.max(m, this.a[p]! < 0.02 && m > 0.05 ? 1 : 0) : m;
    for (let k = 0; k < 3; k++) this.c[i + k] = this.c[i + k]! + (color[k]! - this.c[i + k]!) * t;
    if (cut) this.a[p] = Math.max(this.a[p]!, m);
  }

  shade(f: Shade): this {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const i = (x + y * SIZE) * 3;
        const m = f(x + 0.5, y + 0.5);
        this.c[i] = this.c[i]! * m; this.c[i + 1] = this.c[i + 1]! * m; this.c[i + 2] = this.c[i + 2]! * m;
      }
    return this;
  }

  setAlpha(f: Shade): this {
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) this.a[x + y * SIZE] = clamp01(f(x + 0.5, y + 0.5));
    return this;
  }

  /** Potez kistom kroz točke [x, y, x, y, ...]. */
  stroke(pts: readonly number[], s: StrokeStyle): this {
    const segs = pts.length / 2 - 1;
    const alpha = s.alpha ?? 1, taper = s.taper ?? 0, wrap = s.wrap ?? true;
    const reach = s.width / 2 + 0.5;
    const mask: Shade = (x, y) => {
      let best = 0;
      for (let k = 0; k < segs; k++) {
        const ax = pts[k * 2]!, ay = pts[k * 2 + 1]!, bx = pts[k * 2 + 2]!, by = pts[k * 2 + 3]!;
        const ex = bx - ax, ey = by - ay;
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        const px = (wrap ? mx + wrapDelta(x - mx) : x) - ax;
        const py = (wrap ? my + wrapDelta(y - my) : y) - ay;
        const t = clamp01((px * ex + py * ey) / (ex * ex + ey * ey || 1));
        const dx = px - ex * t, dy = py - ey * t;
        // Vecina piksela je izvan poteza; za njih se preskacu korijen i potencija.
        if (dx * dx + dy * dy >= reach * reach) continue;
        const g = (k + t) / segs;
        const w = (s.width / 2) * (1 - taper * Math.abs(g * 2 - 1) ** 1.6);
        best = Math.max(best, clamp01(w + 0.5 - Math.hypot(dx, dy)));
      }
      return best * alpha;
    };
    return this.blend(s.color, mask, s.cut ?? false);
  }

  blob(cx: number, cy: number, rx: number, ry: number, color: Rgb, alpha = 1, cut = false): this {
    const k = Math.min(rx, ry);
    return this.blend(color, (x, y) => {
      const d = Math.hypot(wrapDelta(x - cx) / rx, wrapDelta(y - cy) / ry);
      return clamp01((1 - d) * k + 0.5) * alpha;
    }, cut);
  }

  ring(cx: number, cy: number, r: number, width: number, color: Rgb, alpha = 1): this {
    return this.blend(color, (x, y) => clamp01(width / 2 + 0.5 - Math.abs(Math.hypot(x - cx, y - cy) - r)) * alpha);
  }

  toPixels(): Uint8ClampedArray {
    const out = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let p = 0; p < SIZE * SIZE; p++) {
      out[p * 4] = this.c[p * 3]!;
      out[p * 4 + 1] = this.c[p * 3 + 1]!;
      out[p * 4 + 2] = this.c[p * 3 + 2]!;
      out[p * 4 + 3] = this.a[p]! * 255;
    }
    return out;
  }
}

/** Točke zavojnice oko središta, za godove i tutnjit. */
export function spiral(cx: number, cy: number, r0: number, r1: number, turns: number, phase = 0): number[] {
  const pts: number[] = [];
  const n = Math.max(6, Math.ceil(turns * 12));
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = phase + t * turns * Math.PI * 2, r = r0 + (r1 - r0) * t;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  return pts;
}

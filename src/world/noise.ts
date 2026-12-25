import { mulberry32 } from '../shared';

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Glatki prijelaz 0..1; ulaz izvan raspona se ograničava. */
export function smooth(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Skalarni umnožak s jednim od osam smjerova u ravnini. */
function grad2(h: number, x: number, y: number): number {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return x - y;
    case 2: return y - x;
    case 3: return -x - y;
    case 4: return 1.414 * x;
    case 5: return -1.414 * x;
    case 6: return 1.414 * y;
    default: return -1.414 * y;
  }
}

/** Skalarni umnožak s jednim od dvanaest smjerova prema bridovima kocke. */
function grad3(h: number, x: number, y: number, z: number): number {
  const k = h & 15;
  const u = k < 8 ? x : y;
  const v = k < 4 ? y : k === 12 || k === 14 ? x : z;
  return ((k & 1) === 0 ? u : -u) + ((k & 2) === 0 ? v : -v);
}

/** Gradijentni šum, otprilike -0.9..0.9, bez alokacija pri uzorkovanju. */
export class Noise {
  private readonly perm = new Uint8Array(512);

  constructor(seed: number) {
    const rng = mulberry32(seed);
    const p = this.perm;
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = p[i]!;
      p[i] = p[j]!;
      p[j] = t;
    }
    p.copyWithin(256, 0, 256);
  }

  at2(x: number, y: number): number {
    const p = this.perm;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const X = fx & 255;
    const Y = fy & 255;
    const dx = x - fx;
    const dy = y - fy;
    const u = fade(dx);
    const a = p[X]! + Y;
    const b = p[X + 1]! + Y;
    return lerp(
      lerp(grad2(p[a & 511]!, dx, dy), grad2(p[b & 511]!, dx - 1, dy), u),
      lerp(grad2(p[(a + 1) & 511]!, dx, dy - 1), grad2(p[(b + 1) & 511]!, dx - 1, dy - 1), u),
      fade(dy),
    );
  }

  at3(x: number, y: number, z: number): number {
    const p = this.perm;
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const X = fx & 255;
    const Y = fy & 255;
    const Z = fz & 255;
    const dx = x - fx;
    const dy = y - fy;
    const dz = z - fz;
    const u = fade(dx);
    const v = fade(dy);
    const a = p[X]! + Y;
    const b = p[X + 1]! + Y;
    const aa = p[a & 511]! + Z;
    const ab = p[(a + 1) & 511]! + Z;
    const ba = p[b & 511]! + Z;
    const bb = p[(b + 1) & 511]! + Z;
    const near = lerp(
      lerp(grad3(p[aa & 511]!, dx, dy, dz), grad3(p[ba & 511]!, dx - 1, dy, dz), u),
      lerp(grad3(p[ab & 511]!, dx, dy - 1, dz), grad3(p[bb & 511]!, dx - 1, dy - 1, dz), u),
      v,
    );
    const far = lerp(
      lerp(grad3(p[(aa + 1) & 511]!, dx, dy, dz - 1), grad3(p[(ba + 1) & 511]!, dx - 1, dy, dz - 1), u),
      lerp(grad3(p[(ab + 1) & 511]!, dx, dy - 1, dz - 1), grad3(p[(bb + 1) & 511]!, dx - 1, dy - 1, dz - 1), u),
      v,
    );
    return lerp(near, far, fade(dz));
  }
}

/**
 * Predmemorija čistih funkcija dviju cjelobrojnih koordinata. Zadnji rezultat pamti se
 * zasebno jer se susjedni stupci gotovo uvijek pitaju za istu ćeliju.
 */
export class CellMemo<T> {
  private readonly map = new Map<number, T>();
  private lastKey = NaN;
  private last: T | undefined;

  constructor(private readonly compute: (i: number, j: number) => T, private readonly limit = 4096) {}

  get(i: number, j: number): T {
    const key = (i + 0x100000) * 0x200000 + (j + 0x100000);
    if (key === this.lastKey) return this.last as T;
    let v = this.map.get(key);
    if (v === undefined) {
      v = this.compute(i, j);
      if (this.map.size >= this.limit) this.map.clear();
      this.map.set(key, v);
    }
    this.lastKey = key;
    this.last = v;
    return v;
  }
}

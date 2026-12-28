export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  else if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

/** Ponovljiv izvor slučajnosti (mulberry32): ista utrka uvijek ima iste protivnike i iste pogreške. */
export class Random {
  private a: number;

  constructor(seed: number) { this.a = seed >>> 0; }

  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
}

/** Mijena u rasponu približno [-1, 1] koja se glatko kreće prema novim slučajnim ciljevima. */
export class Drift {
  private value = 0;
  private target = 0;
  private left = 0;

  constructor(private readonly rng: Random, private readonly period: number) {}

  update(dt: number): number {
    this.left -= dt;
    if (this.left <= 0) {
      this.left = this.period * this.rng.range(0.6, 1.4);
      this.target = this.rng.range(-1, 1);
    }
    this.value += (this.target - this.value) * (1 - Math.exp(-3 * dt / this.period));
    return this.value;
  }
}

export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

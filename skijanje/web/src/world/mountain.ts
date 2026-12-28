import type { IMountain, Obstacle, PisteHit, SurfaceSample, Vec3 } from '../shared/contracts';
import type { MountainData } from '../shared/mountain-types';
import type { MountainRaw } from './decode';
import { ObstacleIndex } from './obstacles';
import { PisteIndex } from './piste-index';
import { kickerHeight, mogulHeight } from './shapes';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const EPS = 0.05;

export function createMountain(data: MountainData, raw: MountainRaw): IMountain {
  const n = data.cells + 1;
  const cell = data.size / data.cells;
  const inv = 1 / cell;
  const half = data.size / 2;
  const last = data.cells - 1e-6;
  const H = raw.heights;
  const { sdf, ice, rock, forest, lateral } = raw;
  const { moguls, kickers } = data;

  /** Red kontrolnih točaka s težinama; stupac izvan karte ponavlja rubni. */
  const row = (j: number, i: number, a: number, b: number, c: number, d: number): number => {
    const k = (j < 0 ? 0 : j >= n ? n - 1 : j) * n;
    return H[k + (i > 0 ? i - 1 : 0)]! * a + H[k + i]! * b + H[k + i + 1]! * c + H[k + (i + 2 < n ? i + 2 : n - 1)]! * d;
  };

  const spline = (x: number, z: number): number => {
    let u = (x + half) * inv, v = (z + half) * inv;
    u = u < 0 ? 0 : u > last ? last : u;
    v = v < 0 ? 0 : v > last ? last : v;
    const i = u | 0, j = v | 0;
    u -= i; v -= j;
    const u2 = u * u, u3 = u2 * u, v2 = v * v, v3 = v2 * v;
    const a = (1 - 3 * u + 3 * u2 - u3) / 6, b = (3 * u3 - 6 * u2 + 4) / 6, c = (3 * (u + u2 - u3) + 1) / 6, d = u3 / 6;
    return row(j - 1, i, a, b, c, d) * ((1 - 3 * v + 3 * v2 - v3) / 6) + row(j, i, a, b, c, d) * ((3 * v3 - 6 * v2 + 4) / 6)
      + row(j + 1, i, a, b, c, d) * ((3 * (v + v2 - v3) + 1) / 6) + row(j + 2, i, a, b, c, d) * (v3 / 6);
  };

  const terrainHeight = (x: number, z: number): number => spline(x, z) + mogulHeight(moguls, x, z);

  const height = (x: number, z: number): number => {
    let top = 0;
    for (let k = 0; k < kickers.length; k++) {
      const h = kickerHeight(kickers[k]!, x, z);
      if (h > top) top = h;
    }
    return terrainHeight(x, z) + top;
  };

  const normal = (x: number, z: number, out: Vec3): Vec3 => {
    let u = (x + half) * inv, v = (z + half) * inv;
    u = u < 0 ? 0 : u > last ? last : u;
    v = v < 0 ? 0 : v > last ? last : v;
    const i = u | 0, j = v | 0;
    u -= i; v -= j;
    const u2 = u * u, u3 = u2 * u, v2 = v * v, v3 = v2 * v;
    const a = (1 - 3 * u + 3 * u2 - u3) / 6, b = (3 * u3 - 6 * u2 + 4) / 6, c = (3 * (u + u2 - u3) + 1) / 6, d = u3 / 6;
    const da = -(1 - 2 * u + u2) / 2, db = (3 * u2 - 4 * u) / 2, dc = (1 + 2 * u - 3 * u2) / 2, dd = u2 / 2;
    let gx = row(j - 1, i, da, db, dc, dd) * ((1 - 3 * v + 3 * v2 - v3) / 6) + row(j, i, da, db, dc, dd) * ((3 * v3 - 6 * v2 + 4) / 6)
      + row(j + 1, i, da, db, dc, dd) * ((3 * (v + v2 - v3) + 1) / 6) + row(j + 2, i, da, db, dc, dd) * (v3 / 6);
    let gz = row(j - 1, i, a, b, c, d) * (-(1 - 2 * v + v2) / 2) + row(j, i, a, b, c, d) * ((3 * v2 - 4 * v) / 2)
      + row(j + 1, i, a, b, c, d) * ((1 + 2 * v - 3 * v2) / 2) + row(j + 2, i, a, b, c, d) * (v2 / 2);
    gx = gx * inv + (mogulHeight(moguls, x + EPS, z) - mogulHeight(moguls, x - EPS, z)) / (2 * EPS);
    gz = gz * inv + (mogulHeight(moguls, x, z + EPS) - mogulHeight(moguls, x, z - EPS)) / (2 * EPS);
    for (let k = 0; k < kickers.length; k++) {
      const q = kickers[k]!;
      const h = kickerHeight(q, x, z);
      if (h <= 0) continue;
      // Uzduž zaleta analitički: razlika preko ruba skakaonice dala bi okomitu plohu.
      const s = Math.sin(q.heading), co = Math.cos(q.heading);
      const t = 1 + (-(x - q.x) * s - (z - q.z) * co) / q.length;
      const slope = (2 * h) / (Math.max(t, 1e-3) * q.length);
      gx -= s * slope;
      gz -= co * slope;
    }
    const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    out.x = -gx * l; out.y = l; out.z = -gz * l;
    return out;
  };

  /** Udio polja grba u kojem se snijeg ne ravna. */
  const bumpy = (x: number, z: number): number => {
    let f = 0;
    for (let k = 0; k < moguls.length; k++) {
      const m = moguls[k]!;
      const dx = x - m.x, dz = z - m.z, c = Math.cos(m.rot), s = Math.sin(m.rot);
      f = Math.max(f, clamp01(2.5 * (1 - ((dx * c - dz * s) / m.rx) ** 2 - ((dx * s + dz * c) / m.rz) ** 2)));
    }
    return f;
  };

  const surface = (x: number, z: number, out: SurfaceSample): SurfaceSample => {
    let u = (x + half) * inv, v = (z + half) * inv;
    u = u < 0 ? 0 : u > last ? last : u;
    v = v < 0 ? 0 : v > last ? last : v;
    const i = u | 0, j = v | 0, k = j * n + i;
    u -= i; v -= j;
    const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
    const edge = (sdf[k]! * w0 + sdf[k + 1]! * w1 + sdf[k + n]! * w2 + sdf[k + n + 1]! * w3 - 128) / 4;
    const groomed = smooth(-1, 1.2, edge);
    out.sdf = edge;
    out.ice = (ice[k]! * w0 + ice[k + 1]! * w1 + ice[k + n]! * w2 + ice[k + n + 1]! * w3) / 255;
    out.rock = (rock[k]! * w0 + rock[k + 1]! * w1 + rock[k + n]! * w2 + rock[k + n + 1]! * w3) / 255;
    const trees = (forest[k]! * w0 + forest[k + 1]! * w1 + forest[k + n]! * w2 + forest[k + n + 1]! * w3) / 255;
    const bumps = groomed > 0 ? bumpy(x, z) : 0;
    out.groomed = groomed * (1 - 0.75 * bumps);
    // Pod krošnjama je snijega manje, a vjetar i stijena ga odnose.
    out.powder = (1 - groomed) * (1 - 0.35 * trees) * (1 - out.rock) * (1 - 0.8 * out.ice);
    const l0 = lateral[k]!, l1 = lateral[k + 1]!, l2 = lateral[k + n]!, l3 = lateral[k + n + 1]!;
    const lo = Math.min(l0, l1, l2, l3), hi = Math.max(l0, l1, l2, l3);
    // Na granici dviju staza pomak skače, pa ondje vrijedi najbliži čvor.
    out.lateral = (hi - lo > 650 ? (v < 0.5 ? (u < 0.5 ? l0 : l1) : u < 0.5 ? l2 : l3) : l0 * w0 + l1 * w1 + l2 * w2 + l3 * w3) / 100;
    return out;
  };

  const blocks = new ObstacleIndex(data, raw, terrainHeight);
  const near = new PisteIndex(data);
  return {
    data, raw, height, terrainHeight, normal, surface,
    obstacles: (x: number, z: number, radius: number, out: Obstacle[]) => blocks.query(x, z, radius, out),
    nearestPiste: (x: number, z: number, out: PisteHit) => near.query(x, z, out),
  };
}

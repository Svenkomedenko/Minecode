import type { GateData, PisteData, RaceData } from '../shared/mountain-types';
import { clamp, wrapAngle } from './util';

/** Putanja kao gusta lomljena crta s duljinom luka i predznačenom zakrivljenošću (+ zavoj udesno). */
export class Line {
  readonly count: number;
  readonly s: Float64Array;
  readonly curve: Float64Array;
  readonly length: number;

  constructor(readonly x: Float64Array, readonly z: Float64Array) {
    const n = x.length;
    this.count = n;
    this.s = new Float64Array(n);
    this.curve = new Float64Array(n);
    for (let i = 1; i < n; i++) this.s[i] = at(this.s, i - 1) + Math.hypot(at(x, i) - at(x, i - 1), at(z, i) - at(z, i - 1));
    this.length = at(this.s, n - 1);
    for (let i = 1; i < n - 1; i++) {
      const a = Math.atan2(-(at(x, i) - at(x, i - 1)), -(at(z, i) - at(z, i - 1)));
      const b = Math.atan2(-(at(x, i + 1) - at(x, i)), -(at(z, i + 1) - at(z, i)));
      this.curve[i] = -wrapAngle(b - a) / Math.max(0.1, (at(this.s, i + 1) - at(this.s, i - 1)) / 2);
    }
  }

  /** Indeks odsječka koji sadrži duljinu s, tražen od zadnjeg poznatog. */
  index(s: number, hint: number): number {
    let i = clamp(hint, 0, this.count - 2);
    while (i < this.count - 2 && at(this.s, i + 1) < s) i++;
    while (i > 0 && at(this.s, i) > s) i--;
    return i;
  }

  /** Duljina luka najbliže točke; traži se u prozoru oko zadnje da se ne preskoči na drugi dio staze. */
  project(x: number, z: number, near: number, back = 15, ahead = 40): number {
    let i = this.index(Math.max(0, near - back), 0);
    let best = Infinity; let bestS = near;
    for (; i < this.count - 1 && at(this.s, i) < near + ahead; i++) {
      const ax = at(this.x, i); const az = at(this.z, i);
      const ex = at(this.x, i + 1) - ax; const ez = at(this.z, i + 1) - az;
      const t = clamp(((x - ax) * ex + (z - az) * ez) / Math.max(1e-9, ex * ex + ez * ez), 0, 1);
      const dx = x - ax - t * ex; const dz = z - az - t * ez;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bestS = at(this.s, i) + t * (at(this.s, i + 1) - at(this.s, i)); }
    }
    return bestS;
  }

  pointX(s: number, i: number): number { return mix(this.x, this.s, s, i); }
  pointZ(s: number, i: number): number { return mix(this.z, this.s, s, i); }

  /** Smjer (yaw) odsječka i. */
  heading(i: number): number {
    const k = clamp(i, 0, this.count - 2);
    return Math.atan2(-(at(this.x, k + 1) - at(this.x, k)), -(at(this.z, k + 1) - at(this.z, k)));
  }
}

function at(a: Float64Array, i: number): number { return a[i] ?? 0; }

function mix(a: Float64Array, s: Float64Array, v: number, i: number): number {
  const s0 = at(s, i); const s1 = at(s, i + 1);
  const t = s1 > s0 ? clamp((v - s0) / (s1 - s0), 0, 1) : 0;
  return at(a, i) + t * (at(a, i + 1) - at(a, i));
}

/** Jedinični vektor udesno za zadani yaw. */
export function rightX(heading: number): number { return Math.cos(heading); }
export function rightZ(heading: number): number { return -Math.sin(heading); }

/** Motke vrata: unutarnja je na strani zavoja, vanjska nasuprot. */
export function polePositions(g: GateData): { ix: number; iz: number; ox: number; oz: number } {
  const h = g.turn * g.width / 2;
  const rx = rightX(g.heading); const rz = rightZ(g.heading);
  return { ix: g.x + rx * h, iz: g.z + rz * h, ox: g.x - rx * h, oz: g.z - rz * h };
}

/**
 * Trkaća putanja: najglađa krivulja (najmanji zbroj kvadrata promjene smjera) koja kroz svaka vrata prolazi između
 * motki, na razmaku `clearance` od unutarnje. Točke na vratima smiju kliziti po spojnici motki, pa solver sam nađe
 * mjesto s najblažim zavojem.
 */
export function racingLine(race: RaceData, laneX: number, laneZ: number, clearance: number, runout: number): Line {
  const spacing = race.kind === 'slalom' ? 1.2 : race.kind === 'giant' ? 2 : 3.5;
  const wx = [laneX]; const wz = [laneZ];
  for (const g of race.gates) {
    const p = polePositions(g);
    const t = clamp(clearance / g.width, 0.05, 0.5);
    wx.push(p.ix + (p.ox - p.ix) * t); wz.push(p.iz + (p.oz - p.iz) * t);
  }
  const f = race.finish;
  wx.push(f.x); wz.push(f.z);
  wx.push(f.x - Math.sin(f.heading) * runout); wz.push(f.z - Math.cos(f.heading) * runout);

  const xs: number[] = []; const zs: number[] = []; const gateAt: number[] = [];
  for (let k = 0; k + 1 < wx.length; k++) {
    const ax = wx[k] ?? 0; const az = wz[k] ?? 0; const bx = wx[k + 1] ?? 0; const bz = wz[k + 1] ?? 0;
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / spacing));
    gateAt.push(xs.length);
    for (let i = 0; i < n; i++) {
      // Početna krivulja već ima zaobljene prijelaze, pa solver brže dođe do rješenja.
      const t = i / n; const e = t * t * (3 - 2 * t);
      const along = race.kind === 'downhill' ? t : t * 0.4 + e * 0.6;
      xs.push(ax + (bx - ax) * along); zs.push(az + (bz - az) * along);
    }
  }
  gateAt.push(xs.length);
  xs.push(wx[wx.length - 1] ?? 0); zs.push(wz[wz.length - 1] ?? 0);

  const x = Float64Array.from(xs); const z = Float64Array.from(zs);
  const gateOf = new Int32Array(x.length).fill(-1);
  gateAt.forEach((i, k) => { if (k > 0 && k <= race.gates.length) gateOf[i] = k - 1; });
  const finishAt = gateAt[race.gates.length + 1] ?? x.length - 1;
  const n = x.length;
  for (let it = 0; it < 900; it++) {
    for (let i = 2; i < n - 1; i++) {
      if (i === finishAt) continue;
      const i2 = Math.min(n - 1, i + 2);
      let nx = (4 * (at(x, i - 1) + at(x, i + 1)) - at(x, i - 2) - (i + 2 < n ? at(x, i2) : 2 * at(x, n - 1) - at(x, i))) / 6;
      let nz = (4 * (at(z, i - 1) + at(z, i + 1)) - at(z, i - 2) - (i + 2 < n ? at(z, i2) : 2 * at(z, n - 1) - at(z, i))) / 6;
      const g = race.gates[gateOf[i] ?? -1];
      if (g) {
        const rx = rightX(g.heading); const rz = rightZ(g.heading);
        // Bočni pomak od unutarnje motke prema vanjskoj.
        const off = -g.turn * ((nx - g.x) * rx + (nz - g.z) * rz) + g.width / 2;
        const o = clamp(off, clearance, Math.max(clearance, g.width - Math.max(0.8, clearance)));
        const lat = g.turn * (g.width / 2 - o);
        nx = g.x + rx * lat; nz = g.z + rz * lat;
      }
      x[i] = nx; z[i] = nz;
    }
  }
  return new Line(x, z);
}

/** Os staze kao putanja s razmakom točaka oko 4 m, zaglađena da skijaš ne slijedi lomove uzorkovanja. */
export function pisteLine(piste: PisteData): Line {
  const src = new Line(Float64Array.from(piste.line, (p) => p[0]), Float64Array.from(piste.line, (p) => p[1]));
  const n = Math.max(4, Math.round(src.length / 4));
  const x = new Float64Array(n + 1); const z = new Float64Array(n + 1);
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = src.length * i / n;
    k = src.index(s, k);
    x[i] = src.pointX(s, k); z[i] = src.pointZ(s, k);
  }
  for (let it = 0; it < 12; it++) {
    for (let i = 1; i < n; i++) {
      x[i] = (at(x, i - 1) + 2 * at(x, i) + at(x, i + 1)) / 4;
      z[i] = (at(z, i - 1) + 2 * at(z, i) + at(z, i + 1)) / 4;
    }
  }
  return new Line(x, z);
}

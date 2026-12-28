/**
 * Kinematika liftova bez three.js-a: ista se logika prenosi u GDScript za Quest,
 * zato nema zatvaranja (closures) ni privremenih objekata, samo klase i ravna polja.
 */
import type { LiftRide, Vec3 } from '../shared/contracts';
import type { LiftData, LiftKind, PosePoint } from '../shared/mountain-types';

const TAU = Math.PI * 2;
const GRAVITY = 9.81;
const TABLE_STEP = 0.5;
const SPEED_STEP = 0.25;
const TIME_STEP = 0.1;
/** Sat vjetra vraća se na nulu svakih sat vremena; frekvencije su mu cjelobrojni umnošci pa skoka nema. */
const WIND_PERIOD = 3600;
export const STAND_EYE = 1.62;

export interface LoopSample { x: number; y: number; z: number; /** Jedinična tangenta. */ tx: number; ty: number; tz: number; heading: number }

export interface CarrierPose extends LoopSample {
  s: number;
  speed: number;
  /** Zakret njihanja: naprijed u smjeru vožnje i udesno (rad). */
  swing: number;
  roll: number;
}

/** Mjere nosača od užeta do sjedala ili poda, jednake onima u modelima. */
export interface CarrierGeometry {
  /** Okomito od užeta do sjedala (sjedežnica) odnosno poda (gondola). */
  drop: number;
  seatPitch: number;
}

interface KindConfig {
  acceleration: number;
  /** Najmanji razmak nosača u postaji; ispod toga bi se sudarali. */
  minGap: number;
  /** Spora zona poslije mjesta ukrcaja i prije iskrcaja. */
  slowAfterBoard: number;
  slowBeforeUnload: number;
  damping: number;
  wind: number;
}

const KINDS: Record<LiftKind, KindConfig> = {
  chair: { acceleration: 1.3, minGap: 3.2, slowAfterBoard: 2.2, slowBeforeUnload: 2.5, damping: 0.11, wind: 0.012 },
  gondola: { acceleration: 1.1, minGap: 3.4, slowAfterBoard: 2.6, slowBeforeUnload: 2.2, damping: 0.16, wind: 0.007 },
  tbar: { acceleration: 1, minGap: 4, slowAfterBoard: 0, slowBeforeUnload: 0, damping: 0.25, wind: 0.02 },
};

export function defaultGeometry(kind: LiftKind): CarrierGeometry {
  return { drop: kind === 'chair' ? 3.6 : kind === 'gondola' ? 3.8 : 2.4, seatPitch: kind === 'gondola' ? 0.4 : 0.525 };
}

export function wrap(value: number, period: number): number {
  const r = value % period;
  return r < 0 ? r + period : r;
}

export function angleDelta(from: number, to: number): number {
  return wrap(to - from + Math.PI, TAU) - Math.PI;
}

export function smooth(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

export function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x3c6ef372, 0xc2b2ae35) ^ Math.imul(c + 0x1b873593, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Zatvorena putanja užeta preuzorkovana jednoliko po luku, da je položaj za zadani s dohvat iz polja. */
export class LoopTable {
  readonly length: number;
  private readonly count: number;
  private readonly step: number;
  /** x, y, z, tx, ty, tz po čvoru; zadnji je čvor jednak prvomu. */
  private readonly data: Float64Array;

  constructor(points: readonly (readonly [number, number, number])[]) {
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last || points.length < 3) throw new Error('Putanja lifta mora imati barem tri točke.');
    const closed = Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 0.01;
    const source = closed ? points : [...points, first];
    const cumulative = new Float64Array(source.length);
    for (let i = 1; i < source.length; i++) {
      const a = source[i - 1]!;
      const b = source[i]!;
      cumulative[i] = cumulative[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
    this.length = cumulative[source.length - 1]!;
    this.count = Math.max(8, Math.round(this.length / TABLE_STEP));
    this.step = this.length / this.count;
    const d = new Float64Array((this.count + 1) * 6);
    let seg = 1;
    for (let i = 0; i <= this.count; i++) {
      const s = Math.min(i * this.step, this.length);
      while (seg < source.length - 1 && cumulative[seg]! < s) seg++;
      const a = source[seg - 1]!;
      const b = source[seg]!;
      const f = (s - cumulative[seg - 1]!) / Math.max(1e-9, cumulative[seg]! - cumulative[seg - 1]!);
      for (let c = 0; c < 3; c++) d[i * 6 + c] = a[c]! + (b[c]! - a[c]!) * f;
    }
    for (let i = 0; i <= this.count; i++) {
      // Tangenta preko dva koraka briše lomove na čvorovima izvornih podataka.
      const p = wrap(i - 2, this.count) * 6;
      const q = wrap(i + 2, this.count) * 6;
      const x = d[q]! - d[p]!;
      const y = d[q + 1]! - d[p + 1]!;
      const z = d[q + 2]! - d[p + 2]!;
      const l = Math.hypot(x, y, z) || 1;
      d[i * 6 + 3] = x / l;
      d[i * 6 + 4] = y / l;
      d[i * 6 + 5] = z / l;
    }
    this.data = d;
  }

  sample(s: number, out: LoopSample): void {
    const u = wrap(s, this.length) / this.step;
    const i = Math.min(this.count - 1, Math.floor(u));
    const f = u - i;
    const a = i * 6;
    const d = this.data;
    out.x = d[a]! + (d[a + 6]! - d[a]!) * f;
    out.y = d[a + 1]! + (d[a + 7]! - d[a + 1]!) * f;
    out.z = d[a + 2]! + (d[a + 8]! - d[a + 2]!) * f;
    const tx = d[a + 3]! + (d[a + 9]! - d[a + 3]!) * f;
    const ty = d[a + 4]! + (d[a + 10]! - d[a + 4]!) * f;
    const tz = d[a + 5]! + (d[a + 11]! - d[a + 5]!) * f;
    const l = Math.hypot(tx, ty, tz) || 1;
    out.tx = tx / l;
    out.ty = ty / l;
    out.tz = tz / l;
    out.heading = Math.atan2(-tx, -tz);
  }
}

export function newSample(): LoopSample {
  return { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: -1, heading: 0 };
}

export function newCarrierPose(): CarrierPose {
  return { ...newSample(), s: 0, speed: 0, swing: 0, roll: 0 };
}

/**
 * Jedna uspinjača: svi nosači dijele istu funkciju s(t) s jednakim vremenskim pomakom.
 * Zato se u postaji sami zgusnu, na užetu razmaknu, a nikad se ne mogu sustići.
 */
export class LiftLine {
  readonly table: LoopTable;
  readonly length: number;
  readonly unloadAt: number;
  readonly count: number;
  readonly stationSpeed: number;
  readonly lineSpeed: number;
  /** Trajanje punog kruga i vremenski razmak dvaju nosača. */
  readonly period: number;
  readonly headway: number;
  /** Početak i kraj okreta oko donjeg i gornjeg kotača. */
  readonly bottomArcStart: number;
  readonly bottomArcEnd: number;
  readonly topArcStart: number;
  readonly topArcEnd: number;
  readonly unloadTime: number;
  time = 0;
  laps = 0;
  wind = 0;

  private readonly nodes: number;
  private readonly nodeStep: number;
  private readonly posAt: Float64Array;
  private readonly speedAt: Float64Array;
  private readonly swingAt: Float64Array;
  private readonly rollAt: Float64Array;
  private readonly doorOpen: number;
  private readonly doorClose: number;
  private readonly doorOpenTop: number;
  private readonly doorCloseTop: number;

  constructor(readonly data: LiftData, readonly geometry: CarrierGeometry, private readonly seed = 1) {
    const kind = KINDS[data.kind];
    this.table = new LoopTable(data.loop);
    this.length = this.table.length;
    this.unloadAt = data.unloadAt * (this.length / data.loopLength);
    this.count = Math.max(1, Math.round(data.loopLength / data.spacing));
    this.lineSpeed = data.lineSpeed;
    this.topArcStart = this.findTurn(this.unloadAt, 1, 0.985);
    this.topArcEnd = this.findTurn(this.unloadAt, 1, -0.985);
    this.bottomArcEnd = this.findTurn(this.length, -1, 0.985);
    this.bottomArcStart = this.findTurn(this.length, -1, -0.985);

    const n = Math.max(16, Math.round(this.length / SPEED_STEP));
    const ds = this.length / n;
    const speed = new Float64Array(n + 1);
    let station = Math.min(data.stationSpeed, data.lineSpeed);
    let period = 0;
    // Brža postaja skraćuje krug i time razmak, pa se brzina traži u nekoliko prolaza.
    for (let pass = 0; pass < 6; pass++) {
      period = this.fillSpeed(speed, ds, station, kind);
      const gap = station * (period / this.count);
      if (gap >= kind.minGap || station >= data.lineSpeed) break;
      station = Math.min(data.lineSpeed, (station * kind.minGap * 1.02) / gap);
    }
    this.stationSpeed = station;
    this.period = period;
    this.headway = period / this.count;

    this.nodes = Math.max(16, Math.round(period / TIME_STEP));
    this.nodeStep = period / this.nodes;
    this.posAt = new Float64Array(this.nodes + 1);
    this.speedAt = new Float64Array(this.nodes + 1);
    this.swingAt = new Float64Array(this.nodes + 1);
    this.rollAt = new Float64Array(this.nodes + 1);
    let cell = 0;
    let elapsed = 0;
    let cellTime = (2 * ds) / (speed[0]! + speed[1]!);
    for (let j = 0; j < this.nodes; j++) {
      const t = j * this.nodeStep;
      while (cell < n - 1 && elapsed + cellTime < t) {
        elapsed += cellTime;
        cell++;
        cellTime = (2 * ds) / (speed[cell]! + speed[cell + 1]!);
      }
      const local = Math.min(cellTime, t - elapsed);
      const acc = (speed[cell + 1]! - speed[cell]!) / cellTime;
      this.posAt[j] = cell * ds + speed[cell]! * local + 0.5 * acc * local * local;
      this.speedAt[j] = speed[cell]! + acc * local;
    }
    this.posAt[this.nodes] = this.length;
    this.speedAt[this.nodes] = this.speedAt[0]!;
    this.fillSwing(kind.damping);

    this.unloadTime = this.timeAt(this.unloadAt);
    // Vrata se otvaraju tek kad je kabina u sporoj zoni, a zatvorena su prije ubrzavanja.
    this.doorOpen = this.timeAt(Math.max(this.bottomArcStart + 0.5, this.length - 6));
    this.doorClose = this.timeAt(1.1);
    this.doorOpenTop = this.timeAt(this.unloadAt - 1.4);
    this.doorCloseTop = this.timeAt(Math.min(this.unloadAt + 5, this.topArcEnd - 1));
  }

  /** Luk na kojem kosinus zakreta prema polaznom smjeru padne ispod zadanog. */
  private findTurn(from: number, direction: 1 | -1, limitCos: number): number {
    const p = newSample();
    this.table.sample(from - direction * 0.5, p);
    const hx = p.tx;
    const hz = p.tz;
    const limit = this.data.bullwheelRadius * Math.PI + 30;
    for (let d = 0; d < limit; d += 0.25) {
      this.table.sample(from + direction * d, p);
      const cos = (p.tx * hx + p.tz * hz) / (Math.hypot(p.tx, p.tz) * Math.hypot(hx, hz) || 1);
      if (cos < limitCos) return from + direction * d;
    }
    return limitCos > 0 ? from : from + direction * (this.data.bullwheelRadius * Math.PI + 2);
  }

  /** Brzina po luku: spore zone u postajama uz stalno ubrzanje; vraća trajanje kruga. */
  private fillSpeed(speed: Float64Array, ds: number, station: number, kind: KindConfig): number {
    const n = speed.length - 1;
    const detachable = station < this.data.lineSpeed * 0.98;
    for (let i = 0; i <= n; i++) {
      const s = i * ds;
      const bottom = s >= this.bottomArcStart - 0.5 || s <= kind.slowAfterBoard;
      const top = s >= this.unloadAt - kind.slowBeforeUnload && s <= this.topArcEnd + 0.5;
      speed[i] = detachable && (bottom || top) ? station : this.data.lineSpeed;
    }
    const gain = 2 * kind.acceleration * ds;
    for (let i = 1; i <= n * 2; i++) {
      const k = i % n;
      const p = (i - 1) % n;
      speed[k] = Math.min(speed[k]!, Math.sqrt(speed[p]! * speed[p]! + gain));
    }
    for (let i = n * 2; i > 0; i--) {
      const k = i % n;
      const p = (i - 1) % n;
      speed[p] = Math.min(speed[p]!, Math.sqrt(speed[k]! * speed[k]! + gain));
    }
    speed[n] = speed[0]!;
    let period = 0;
    for (let i = 0; i < n; i++) period += (2 * ds) / (speed[i]! + speed[i + 1]!);
    return period;
  }

  /**
   * Njihanje kao prigušeno njihalo koje pobuđuju ubrzanja u postaji i lomovi užeta na stupovima.
   * Izračuna se jednom za cijeli krug, pa ga svi nosači čitaju s vlastitim pomakom.
   */
  private fillSwing(damping: number): void {
    const p = newSample();
    const n = this.nodes;
    const h = this.nodeStep;
    const length = Math.max(1.5, this.geometry.drop * 0.85);
    const omega = Math.sqrt(GRAVITY / length);
    const steps = 5;
    const sub = h / steps;
    let a = 0;
    let va = 0;
    let r = 0;
    let vr = 0;
    let px = 0;
    let pz = 0;
    const start = n - Math.min(n, Math.ceil(60 / h));
    for (let j = start; j < n * 2; j++) {
      const k = j % n;
      this.table.sample(this.posAt[k]!, p);
      const v = this.speedAt[k]!;
      const vx = p.tx * v;
      const vz = p.tz * v;
      const horizontal = Math.hypot(p.tx, p.tz) || 1;
      const fx = p.tx / horizontal;
      const fz = p.tz / horizontal;
      const ax = j === start ? 0 : (vx - px) / h;
      const az = j === start ? 0 : (vz - pz) / h;
      px = vx;
      pz = vz;
      const forward = ax * fx + az * fz;
      const right = -ax * fz + az * fx;
      // U postaji nosač vode tračnice, pa se njihanje brzo smiri prije ukrcaja.
      const guided = v < this.data.lineSpeed * 0.6 ? 0.55 : damping;
      for (let i = 0; i < steps; i++) {
        va += (-omega * omega * a - 2 * guided * omega * va - forward / length) * sub;
        a += va * sub;
        vr += (-omega * omega * r - 2 * guided * omega * vr - right / length) * sub;
        r += vr * sub;
      }
      this.swingAt[k] = Math.max(-0.3, Math.min(0.3, a));
      this.rollAt[k] = Math.max(-0.35, Math.min(0.35, r));
    }
    this.swingAt[n] = this.swingAt[0]!;
    this.rollAt[n] = this.rollAt[0]!;
  }

  update(dt: number): void {
    this.time += dt;
    while (this.time >= this.period) {
      this.time -= this.period;
      this.laps++;
    }
    this.wind = wrap(this.wind + dt, WIND_PERIOD);
  }

  /** Vrijeme unutar kruga za nosač i; 0 = na mjestu ukrcaja. */
  phaseOf(i: number): number {
    return wrap(this.time + i * this.headway, this.period);
  }

  lapOf(i: number): number {
    return this.laps + (this.time + i * this.headway >= this.period ? 1 : 0);
  }

  positionAt(phase: number): number {
    const u = wrap(phase, this.period) / this.nodeStep;
    const j = Math.min(this.nodes - 1, Math.floor(u));
    const f = u - j;
    const p0 = this.posAt[j]!;
    const p1 = this.posAt[j + 1]!;
    const m0 = this.speedAt[j]! * this.nodeStep;
    const m1 = this.speedAt[j + 1]! * this.nodeStep;
    const f2 = f * f;
    const f3 = f2 * f;
    return (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * p1 + (f3 - f2) * m1;
  }

  /** Obrat od `positionAt`: vrijeme u krugu na luku s. */
  timeAt(s: number): number {
    const target = wrap(s, this.length);
    let lo = 0;
    let hi = this.nodes;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.posAt[mid]! <= target) lo = mid;
      else hi = mid;
    }
    const span = this.posAt[hi]! - this.posAt[lo]!;
    return (lo + (span > 1e-9 ? (target - this.posAt[lo]!) / span : 0)) * this.nodeStep;
  }

  carrier(i: number, out: CarrierPose): void {
    const phase = this.phaseOf(i);
    const u = phase / this.nodeStep;
    const j = Math.min(this.nodes - 1, Math.floor(u));
    const f = u - j;
    out.s = this.positionAt(phase);
    out.speed = this.speedAt[j]! + (this.speedAt[j + 1]! - this.speedAt[j]!) * f;
    this.table.sample(out.s, out);
    const kind = KINDS[this.data.kind];
    const free = smooth((out.speed / this.lineSpeed - 0.35) / 0.5);
    const seed = hash01(this.seed, i, 7) * TAU;
    out.swing = this.swingAt[j]! + (this.swingAt[j + 1]! - this.swingAt[j]!) * f
      + free * kind.wind * 0.5 * Math.sin((this.wind * TAU * 1010) / WIND_PERIOD + seed);
    out.roll = this.rollAt[j]! + (this.rollAt[j + 1]! - this.rollAt[j]!) * f
      + free * kind.wind * Math.sin((this.wind * TAU * 830) / WIND_PERIOD + seed * 3);
  }

  /** Sekunde do trenutka kad nosač i dođe na zadano vrijeme kruga. */
  timeUntil(i: number, phase: number): number {
    return wrap(phase - this.phaseOf(i), this.period);
  }

  /** Prvi nosač koji na zadanu točku stiže najranije za `after` sekundi. */
  nextCarrier(phase: number, after: number): number {
    let best = 0;
    let bestTime = Infinity;
    for (let i = 0; i < this.count; i++) {
      const t = this.timeUntil(i, phase);
      if (t >= after && t < bestTime) {
        bestTime = t;
        best = i;
      }
    }
    return best;
  }

  /** 1 = vrata otvorena. */
  door(i: number): number {
    if (this.data.kind !== 'gondola') return 0;
    const t = this.phaseOf(i);
    const sinceBottom = wrap(t - this.doorOpen, this.period);
    const bottomSpan = wrap(this.doorClose - this.doorOpen, this.period);
    if (sinceBottom < bottomSpan) return smooth(sinceBottom / 1.6);
    if (sinceBottom < bottomSpan + 1.6) return 1 - smooth((sinceBottom - bottomSpan) / 1.6);
    if (t < this.doorOpenTop) return 0;
    return t < this.doorCloseTop ? smooth((t - this.doorOpenTop) / 1.6) : 1 - smooth((t - this.doorCloseTop) / 1.6);
  }

  /** 1 = zaštitna šipka spuštena; na praznim sjedežnicama ostaje podignuta. */
  bar(i: number, occupied: boolean): number {
    if (!occupied) return 0;
    const t = this.phaseOf(i);
    if (t > this.unloadTime) return 0;
    return Math.min(smooth((t - 2.6) / 1.8), 1 - smooth((t - (this.unloadTime - 11)) / 1.8));
  }

  /** Bitovi zauzetih sjedala računalnih skijaša; mijenjaju se jednom po krugu, uvijek jednako za isto sjeme. */
  npcSeats(i: number, lap: number): number {
    if (hash01(this.seed, i, lap) < 0.42) return 0;
    let mask = 0;
    for (let k = 0; k < this.places; k++) if (hash01(this.seed * 31 + k, i, lap) < 0.55) mask |= 1 << k;
    return mask;
  }

  get places(): number { return this.data.kind === 'tbar' ? 2 : this.data.seats; }

  /** Bočni pomak sjedala od užeta, + desno. */
  seatOffset(seat: number): number {
    return (seat - (this.places - 1) / 2) * this.geometry.seatPitch;
  }
}

/** Točka na nosaču u svijetu: desno, dolje od užeta i naprijed, uz njihanje. */
export function carrierPoint(c: CarrierPose, right: number, down: number, forward: number, out: Vec3): void {
  const sinP = Math.sin(c.swing);
  const cosP = Math.cos(c.swing);
  const f = forward * cosP + down * sinP;
  const r = right * Math.cos(c.roll) + down * Math.sin(c.roll);
  const sinH = Math.sin(c.heading);
  const cosH = Math.cos(c.heading);
  out.x = c.x - sinH * f + cosH * r;
  out.z = c.z - cosH * f - sinH * r;
  out.y = c.y - down * cosP * Math.cos(c.roll) + forward * sinP + right * Math.sin(c.roll);
}

const PATH_SEGMENTS = 48;

/** Vođeno klizanje po snijegu: Hermiteova krivulja po duljini luka, pa skije uvijek gledaju niz putanju. */
export class GlidePath {
  length = 0;
  travelled = 0;
  speed = 0;
  x = 0;
  z = 0;
  heading = 0;
  duration = 0;
  private endSpeed = 0;
  private cruise = 0;
  private acceleration = 1.6;
  private readonly px = new Float64Array(PATH_SEGMENTS + 1);
  private readonly pz = new Float64Array(PATH_SEGMENTS + 1);
  private readonly cumulative = new Float64Array(PATH_SEGMENTS + 1);

  build(x0: number, z0: number, h0: number, v0: number, x1: number, z1: number, h1: number, v1: number, cruise: number, lead = 0.6): void {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    // Spor skijaš može se okrenuti gotovo na mjestu; brzomu treba luk u početnom smjeru.
    const k0 = Math.min(dist, lead + v0 * 1.4);
    const k1 = Math.min(dist * 1.2, 7);
    const ax = -Math.sin(h0) * k0;
    const az = -Math.cos(h0) * k0;
    const bx = -Math.sin(h1) * k1;
    const bz = -Math.cos(h1) * k1;
    this.cumulative[0] = 0;
    for (let i = 0; i <= PATH_SEGMENTS; i++) {
      const t = i / PATH_SEGMENTS;
      const t2 = t * t;
      const t3 = t2 * t;
      const a = 2 * t3 - 3 * t2 + 1;
      const b = t3 - 2 * t2 + t;
      const c = 3 * t2 - 2 * t3;
      const d = t3 - t2;
      this.px[i] = a * x0 + b * ax + c * x1 + d * bx;
      this.pz[i] = a * z0 + b * az + c * z1 + d * bz;
      if (i > 0) this.cumulative[i] = this.cumulative[i - 1]! + Math.hypot(this.px[i]! - this.px[i - 1]!, this.pz[i]! - this.pz[i - 1]!);
    }
    this.length = this.cumulative[PATH_SEGMENTS]!;
    this.endSpeed = v1;
    this.cruise = Math.max(0.6, cruise);
    // Prekratak put za zadano kočenje traži jače kočenje, a ne prolazak kroz cilj.
    this.acceleration = Math.max(1.6, (v0 * v0 - v1 * v1) / (2 * Math.max(0.5, this.length)));
    this.travelled = 0;
    this.speed = v0;
    let t = 0;
    while (t < 60 && !this.advance(1 / 30, 100)) t += 1 / 30;
    this.duration = t;
    this.travelled = 0;
    this.speed = v0;
    this.heading = h0;
    this.x = x0;
    this.z = z0;
  }

  /** Pomak za dt; istina kad je cilj dosegnut. `turnRate` ograničava okretanje skija. */
  advance(dt: number, turnRate: number): boolean {
    const left = this.length - this.travelled;
    const braking = Math.sqrt(this.endSpeed * this.endSpeed + 2 * this.acceleration * Math.max(0, left));
    const target = Math.min(this.cruise, braking);
    const step = this.acceleration * dt;
    this.speed += Math.max(-step * 1.5, Math.min(step, target - this.speed));
    this.speed = Math.max(0.25, this.speed);
    this.travelled = Math.min(this.length, this.travelled + this.speed * dt);
    const cum = this.cumulative;
    let lo = 0;
    let hi = PATH_SEGMENTS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! <= this.travelled) lo = mid;
      else hi = mid;
    }
    const span = cum[hi]! - cum[lo]!;
    const f = span > 1e-9 ? (this.travelled - cum[lo]!) / span : 0;
    const dx = this.px[hi]! - this.px[lo]!;
    const dz = this.pz[hi]! - this.pz[lo]!;
    this.x = this.px[lo]! + dx * f;
    this.z = this.pz[lo]! + dz * f;
    if (span > 1e-4) {
      const turn = angleDelta(this.heading, Math.atan2(-dx, -dz));
      this.heading += Math.max(-turnRate * dt, Math.min(turnRate * dt, turn));
    }
    return this.length - this.travelled < 0.005;
  }
}

type Stage = 'idle' | 'toQueue' | 'waiting' | 'toMark' | 'onMark' | 'pickup' | 'aboard' | 'stepOut' | 'glideOut';

export interface ExitPose { pos: Vec3; heading: number; speed: number }

export type SnowHeight = (x: number, z: number) => number;

/** Stopala ispred sjedala i ispod njega; oči sjedećeg putnika. */
const SEAT_FEET_FORWARD = 0.52;
const SEAT_FEET_DOWN = 0.48;
const SEAT_EYE_UP = 0.8;
const SEAT_EYE_FORWARD = 0.06;
/** Mjesto u kabini uz prednje staklo. */
const CABIN_FORWARD = 0.3;
const CABIN_WAIT_SIDE = 1.75;
export const TOW_START = 0.6;
export const TOW_LAG = 0.65;
const EXIT_SPEED = 2.6;
const TURN_RATE = 2.6;

/** Igračeva vožnja liftom od reda do iskrcaja. */
export class RideController {
  readonly ride: LiftRide = {
    phase: 'none', lift: null, progress: 0, remaining: 0,
    feet: { x: 0, y: 0, z: 0 }, eye: { x: 0, y: 0, z: 0 }, heading: 0, seated: false,
  };
  line: LiftLine | null = null;
  /** Nosač rezerviran za igrača; -1 kad ga nema. */
  carrier = -1;
  seat = 0;
  /** 0..1 koliko je igrač na nosaču. */
  aboard = 0;
  /** Zaostatak vučenog skijaša iza hvataljke. */
  trail = TOW_START;

  private stage: Stage = 'idle';
  private readonly path = new GlidePath();
  private readonly pose = newCarrierPose();
  private readonly feetTarget: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly eyeTarget: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly from: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly eyeFrom: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly rope = newSample();
  private readonly mark: PosePoint = { x: 0, y: 0, z: 0, heading: 0 };
  private readonly exit: ExitPose = { pos: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 };
  private exitReady = false;
  private stageTime = 0;
  private totalTime = 0;
  private markDuration = 0;
  private lastUntil = 0;
  private pickupPhase = 0;
  private lift = 0;
  private eyeForward = 0;
  private eyeUp = STAND_EYE;
  private headingFrom = 0;
  /** Strana na kojoj su vrata kabine: + desno, izvan petlje užeta. */
  private side = 1;

  constructor(private readonly snow: SnowHeight) {}

  get active(): boolean { return this.stage !== 'idle'; }

  /** Vođeni ukrcaj počinje s mjesta i brzinom kojom je igrač stigao. */
  begin(line: LiftLine, pos: Vec3, heading: number, speed: number): boolean {
    if (this.active) return false;
    this.line = line;
    const d = line.data;
    this.exitReady = false;
    this.totalTime = 0;
    this.aboard = 0;
    this.trail = TOW_START;
    this.side = doorSide(line);
    this.seat = d.kind === 'gondola' ? 0 : Math.floor(line.places / 2);
    line.table.sample(0, this.rope);
    const lateral = d.kind === 'gondola' ? this.side * CABIN_WAIT_SIDE : line.seatOffset(this.seat);
    this.mark.heading = d.kind === 'gondola' ? this.rope.heading + (this.side * Math.PI) / 2 : this.rope.heading;
    this.mark.x = this.rope.x + Math.cos(this.rope.heading) * lateral;
    this.mark.z = this.rope.z - Math.sin(this.rope.heading) * lateral;
    // Hvatište: sjedalo stiže do koljena, vrata do igrača, odnosno sidro malo ispred njega.
    const pickupAt = d.kind === 'chair' ? -SEAT_FEET_FORWARD : d.kind === 'gondola' ? -0.35 : TOW_START;
    this.pickupPhase = line.timeAt(pickupAt);

    const ride = this.ride;
    ride.lift = d;
    ride.seated = false;
    ride.progress = 0;
    this.lift = Math.max(0, pos.y - this.snow(pos.x, pos.z));
    this.eyeForward = 0;
    this.eyeUp = STAND_EYE;
    const v0 = Math.min(speed, 9);
    const toMark = Math.hypot(this.mark.x - pos.x, this.mark.z - pos.z);
    const toQueue = Math.hypot(d.queue.x - pos.x, d.queue.z - pos.z);
    const direct = toMark < 4 || toMark < toQueue;
    let approach = 0;
    if (direct) {
      this.path.build(pos.x, pos.z, heading, v0, this.mark.x, this.mark.z, this.mark.heading, 0, 3);
      this.markDuration = this.path.duration;
      approach = this.path.duration;
      this.enter('toMark');
    } else {
      this.path.build(d.queue.x, d.queue.z, d.queue.heading, 0, this.mark.x, this.mark.z, this.mark.heading, 0, 2.4);
      this.markDuration = this.path.duration;
      this.path.build(pos.x, pos.z, heading, v0, d.queue.x, d.queue.z, d.queue.heading, 0, 4);
      approach = this.markDuration + this.path.duration;
      this.enter('toQueue');
    }
    ride.phase = direct ? 'boarding' : 'queue';
    this.reserve(line, approach + 1.2);
    this.refreshGround();
    return true;
  }

  skip(): void {
    if (!this.active || !this.line) return;
    const e = this.line.data.exit;
    this.finish(e.x, e.z, e.heading, 1.5);
  }

  /**
   * Prekid bez izlaska: tko prekida, sam postavlja igrača. `ride.feet` pritom pokazuje sigurno mjesto na snijegu
   * (gdje igrač stoji, a sa sjedala ili iz kabine red u dolini).
   */
  cancel(): void {
    if (this.active && this.line) {
      const q = this.line.data.queue;
      const f = this.ride.feet;
      if (this.aboard === 0 || this.line.data.kind === 'tbar') this.finish(f.x, f.z, this.ride.heading, 0);
      else this.finish(q.x, q.z, q.heading, 0);
    }
    this.exitReady = false;
  }

  takeExit(): ExitPose | null {
    if (!this.exitReady) return null;
    this.exitReady = false;
    return this.exit;
  }

  private finish(x: number, z: number, heading: number, speed: number): void {
    const e = this.exit;
    e.pos.x = x;
    e.pos.z = z;
    e.pos.y = this.snow(x, z);
    e.heading = angleDelta(0, heading);
    e.speed = speed;
    this.exitReady = true;
    this.stage = 'idle';
    this.carrier = -1;
    this.aboard = 0;
    this.line = null;
    const r = this.ride;
    r.phase = 'none';
    r.lift = null;
    r.progress = 0;
    r.remaining = 0;
    r.seated = false;
    r.feet.x = x;
    r.feet.y = e.pos.y;
    r.feet.z = z;
    r.heading = e.heading;
    this.eyeForward = 0;
    this.eyeUp = STAND_EYE;
    this.refreshEye();
  }

  private enter(stage: Stage): void {
    this.stage = stage;
    this.stageTime = 0;
  }

  private reserve(line: LiftLine, after: number): void {
    this.carrier = line.nextCarrier(this.pickupPhase, after);
    this.lastUntil = line.timeUntil(this.carrier, this.pickupPhase);
  }

  private refreshGround(): void {
    const r = this.ride;
    r.feet.x = this.path.x;
    r.feet.z = this.path.z;
    r.feet.y = this.snow(r.feet.x, r.feet.z) + this.lift;
    r.heading = this.path.heading;
    this.refreshEye();
  }

  private refreshEye(): void {
    const r = this.ride;
    r.eye.x = r.feet.x - Math.sin(r.heading) * this.eyeForward;
    r.eye.z = r.feet.z - Math.cos(r.heading) * this.eyeForward;
    r.eye.y = r.feet.y + this.eyeUp;
  }

  /** Ciljni položaj putnika na nosaču. */
  private computeAboard(line: LiftLine): void {
    line.carrier(this.carrier, this.pose);
    const c = this.pose;
    const drop = line.geometry.drop;
    if (line.data.kind === 'chair') {
      const right = line.seatOffset(this.seat);
      carrierPoint(c, right, drop + SEAT_FEET_DOWN, SEAT_FEET_FORWARD, this.feetTarget);
      carrierPoint(c, right, drop - SEAT_EYE_UP, SEAT_EYE_FORWARD, this.eyeTarget);
    } else if (line.data.kind === 'gondola') {
      carrierPoint(c, 0, drop, CABIN_FORWARD, this.feetTarget);
      carrierPoint(c, 0, drop - STAND_EYE, CABIN_FORWARD, this.eyeTarget);
    } else {
      line.table.sample(c.s - this.trail, this.rope);
      const lateral = line.seatOffset(this.seat);
      this.feetTarget.x = this.rope.x + Math.cos(this.rope.heading) * lateral;
      this.feetTarget.z = this.rope.z - Math.sin(this.rope.heading) * lateral;
      this.feetTarget.y = this.snow(this.feetTarget.x, this.feetTarget.z);
      this.eyeTarget.x = this.feetTarget.x;
      this.eyeTarget.y = this.feetTarget.y + STAND_EYE;
      this.eyeTarget.z = this.feetTarget.z;
      return;
    }
    // Uz visok snijeg pod sjedalom diže se cijeli putnik, a ne samo noge.
    const raise = Math.max(0, this.snow(this.feetTarget.x, this.feetTarget.z) - this.feetTarget.y);
    this.feetTarget.y += raise;
    this.eyeTarget.y += raise;
  }

  update(dt: number): void {
    const line = this.line;
    if (!line || this.stage === 'idle') return;
    this.stageTime += dt;
    this.totalTime += dt;
    // Nijedno stanje ne smije trajati dulje nego što fizički može; tada igrač izlazi na vrhu.
    if (this.totalTime > line.unloadTime + line.headway * 3 + 150) {
      this.skip();
      return;
    }
    const until = line.timeUntil(this.carrier, this.pickupPhase);
    const arrived = until > this.lastUntil + line.period / 2;
    this.lastUntil = until;
    this.lift = Math.max(0, this.lift - dt * 2);
    const ride = this.ride;
    const phase = line.phaseOf(this.carrier);
    this.refreshRemaining(line, until, phase);
    // Nosač je prošao prije nego što je igrač stigao; čeka se sljedeći.
    if (arrived && this.stage === 'toMark') this.reserve(line, this.path.duration + 0.5);
    else if (arrived && (this.stage === 'toQueue' || this.stage === 'waiting')) this.reserve(line, this.markDuration + 1);

    switch (this.stage) {
      case 'toQueue':
        if (this.path.advance(dt, TURN_RATE)) this.enter('waiting');
        this.refreshGround();
        break;
      case 'waiting':
        if (until <= this.markDuration + 1.2) {
          this.path.build(this.path.x, this.path.z, this.path.heading, 0, this.mark.x, this.mark.z, this.mark.heading, 0, 2.4);
          this.markDuration = this.path.duration;
          if (this.path.duration > until) this.reserve(line, this.markDuration + 0.5);
          ride.phase = 'boarding';
          this.enter('toMark');
        }
        this.refreshGround();
        break;
      case 'toMark':
        if (this.path.advance(dt, TURN_RATE)) this.enter('onMark');
        this.refreshGround();
        break;
      case 'onMark':
        this.settleOnMark(dt);
        if (arrived) this.beginPickup();
        break;
      case 'pickup':
        this.updatePickup(dt, line);
        break;
      case 'aboard':
        this.updateAboard(dt, line, phase);
        break;
      case 'stepOut':
        this.updateStepOut(line);
        break;
      case 'glideOut':
        this.updateGlideOut(dt, line);
        break;
    }
  }

  private refreshRemaining(line: LiftLine, until: number, phase: number): void {
    const stage = this.stage;
    if (stage === 'glideOut' || stage === 'stepOut') this.ride.remaining = 0;
    else if (stage === 'aboard' || (stage === 'pickup' && phase < line.period / 2)) this.ride.remaining = Math.max(0, line.unloadTime - phase);
    else if (stage === 'pickup') this.ride.remaining = line.unloadTime + line.period - phase;
    else this.ride.remaining = until + wrap(line.unloadTime - this.pickupPhase, line.period);
  }

  private settleOnMark(dt: number): void {
    const turn = angleDelta(this.path.heading, this.mark.heading);
    this.path.heading += Math.max(-TURN_RATE * dt, Math.min(TURN_RATE * dt, turn));
    // Koljena se malo saviju dok sjedalo prilazi.
    if (this.line?.data.kind === 'chair' && this.lastUntil < 0.8) this.eyeUp += (STAND_EYE - 0.12 - this.eyeUp) * (1 - Math.exp(-dt / 0.25));
    this.refreshGround();
  }

  private beginPickup(): void {
    const r = this.ride;
    this.from.x = r.feet.x;
    this.from.y = r.feet.y;
    this.from.z = r.feet.z;
    this.eyeFrom.x = r.eye.x;
    this.eyeFrom.y = r.eye.y;
    this.eyeFrom.z = r.eye.z;
    this.headingFrom = r.heading;
    this.trail = TOW_START;
    this.enter('pickup');
  }

  private updatePickup(dt: number, line: LiftLine): void {
    const kind = line.data.kind;
    const w = smooth(this.stageTime / (kind === 'chair' ? 0.9 : kind === 'gondola' ? 2 : 0.6));
    if (kind === 'tbar') this.tightenTow(dt, line);
    this.computeAboard(line);
    const r = this.ride;
    // Kod vučnice noge ostaju na snijegu, pa se miješa samo smjer pogleda.
    const move = kind === 'tbar' ? 1 : w;
    // Prag kabine prelazi se prije ulaska, da noge ne prolaze kroz pod.
    const raise = kind === 'gondola' ? smooth(this.stageTime / 1.1) : move;
    r.feet.x = this.from.x + (this.feetTarget.x - this.from.x) * move;
    r.feet.z = this.from.z + (this.feetTarget.z - this.from.z) * move;
    r.feet.y = Math.max(this.from.y + (this.feetTarget.y - this.from.y) * raise, this.snow(r.feet.x, r.feet.z));
    r.eye.x = this.eyeFrom.x + (this.eyeTarget.x - this.eyeFrom.x) * move;
    r.eye.y = this.eyeFrom.y + (this.eyeTarget.y - this.eyeFrom.y) * raise;
    r.eye.z = this.eyeFrom.z + (this.eyeTarget.z - this.eyeFrom.z) * move;
    r.heading = this.headingFrom + angleDelta(this.headingFrom, this.pose.heading) * w;
    r.seated = kind === 'chair' && w > 0.5;
    this.aboard = w;
    if (w >= 1) {
      r.phase = 'riding';
      this.enter('aboard');
    }
  }

  /** Igrač kreće iz mirovanja, a uže se izvlači dok se brzine ne izjednače. */
  private tightenTow(dt: number, line: LiftLine): void {
    const full = TOW_START + line.lineSpeed * TOW_LAG;
    this.trail += (full - this.trail) * (1 - Math.exp(-dt / TOW_LAG));
  }

  private updateAboard(dt: number, line: LiftLine, phase: number): void {
    const kind = line.data.kind;
    if (kind === 'tbar') this.tightenTow(dt, line);
    this.computeAboard(line);
    const r = this.ride;
    r.feet.x = this.feetTarget.x;
    r.feet.y = this.feetTarget.y;
    r.feet.z = this.feetTarget.z;
    r.eye.x = this.eyeTarget.x;
    r.eye.y = this.eyeTarget.y;
    r.eye.z = this.eyeTarget.z;
    r.heading = this.pose.heading;
    this.aboard = 1;
    // Ukrcaj završava malo prije nule luka, pa je s u prvim trenucima još na kraju prethodnog kruga.
    const along = this.pose.s > (line.length + line.unloadAt) / 2 ? this.pose.s - line.length : this.pose.s;
    const s = along - (kind === 'tbar' ? this.trail : 0);
    r.progress = Math.max(0, Math.min(1, s / line.unloadAt));
    if (phase > line.unloadTime - 4 && s > line.unloadAt / 2) r.phase = 'unloading';
    if (s < line.unloadAt - (kind === 'tbar' ? 0.8 : 0.02)) return;
    r.progress = 1;
    r.seated = false;
    if (kind === 'gondola') {
      this.headingFrom = r.heading;
      this.enter('stepOut');
    } else {
      this.startGlideOut(line, this.pose.speed);
    }
  }

  /** Iz kabine se korača bočno na peron, a tek onda klizi prema izlazu. */
  private updateStepOut(line: LiftLine): void {
    line.carrier(this.carrier, this.pose);
    const c = this.pose;
    const w = smooth(this.stageTime / 2);
    const right = this.side * CABIN_WAIT_SIDE * w;
    const forward = CABIN_FORWARD * (1 - w);
    const r = this.ride;
    r.feet.x = c.x - Math.sin(c.heading) * forward + Math.cos(c.heading) * right;
    r.feet.z = c.z - Math.cos(c.heading) * forward - Math.sin(c.heading) * right;
    const ground = this.snow(r.feet.x, r.feet.z);
    const floor = c.y - line.geometry.drop;
    r.feet.y = Math.max(ground, floor + (ground - floor) * smooth((this.stageTime - 0.6) / 1.2));
    r.heading = this.headingFrom - this.side * w * 1.25;
    this.aboard = 1 - w;
    this.eyeForward = 0;
    this.eyeUp = STAND_EYE;
    this.refreshEye();
    if (this.stageTime >= 2) this.startGlideOut(line, line.stationSpeed);
  }

  private startGlideOut(line: LiftLine, speed: number): void {
    const r = this.ride;
    const e = line.data.exit;
    this.lift = Math.max(0, r.feet.y - this.snow(r.feet.x, r.feet.z));
    this.eyeUp = r.eye.y - r.feet.y;
    this.eyeForward = -(r.eye.x - r.feet.x) * Math.sin(r.heading) - (r.eye.z - r.feet.z) * Math.cos(r.heading);
    this.path.build(r.feet.x, r.feet.z, r.heading, Math.max(0.3, speed), e.x, e.z, e.heading, EXIT_SPEED, 3, 5);
    r.phase = 'unloading';
    this.aboard = 0;
    this.enter('glideOut');
  }

  private updateGlideOut(dt: number, line: LiftLine): void {
    const done = this.path.advance(dt, TURN_RATE);
    const w = 1 - Math.exp(-dt / 0.3);
    this.eyeForward -= this.eyeForward * w;
    this.eyeUp += (STAND_EYE - this.eyeUp) * w;
    this.refreshGround();
    if (!done && this.stageTime < 25) return;
    const e = line.data.exit;
    if (done) this.finish(e.x, e.z, this.path.heading, EXIT_SPEED);
    else this.finish(this.path.x, this.path.z, this.path.heading, 1);
  }
}

/** Peron je s vanjske strane petlje, gdje silazno uže ne smeta. */
export function doorSide(line: LiftLine): 1 | -1 {
  const a = newSample();
  const b = newSample();
  line.table.sample(0, a);
  line.table.sample(line.bottomArcStart - 1, b);
  const right = (b.x - a.x) * Math.cos(a.heading) - (b.z - a.z) * Math.sin(a.heading);
  return right > 0 ? -1 : 1;
}

/** Udaljenost igrača od reda ili mjesta ukrcaja, što je bliže. */
export function boardingDistance(d: LiftData, pos: Vec3): number {
  const toQueue = Math.hypot(d.queue.x - pos.x, d.queue.z - pos.z);
  const toBoard = Math.hypot(d.board.x - pos.x, d.board.z - pos.z);
  return Math.min(toQueue, toBoard);
}

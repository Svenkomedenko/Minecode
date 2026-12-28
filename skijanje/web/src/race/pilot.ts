import type { IMountain, Obstacle, SkiInput, SkierState } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { clamp, lerp, wrapAngle } from './util';

const G = 9.81;

export function emptyInput(): SkiInput {
  return { steer: 0, edge: 0, wedge: 0, brake: 0, tuck: 0, pole: 0, jump: false, foreAft: 0 };
}

export function clearInput(i: SkiInput): void {
  i.steer = 0; i.edge = 0; i.wedge = 0; i.brake = 0; i.tuck = 0; i.pole = 0; i.jump = false; i.foreAft = 0;
}

/**
 * Pretvara željenu zakrivljenost putanje u otklon skretanja. Računa kao skijaš koji poznaje svoje skije: isti
 * polumjer R_sc·cos θ i ista granica platforme tan θ kao u fizici, samo obrnuto (bisekcijom).
 */
export class Steering {
  private readonly radius: number;
  private readonly skid: number;
  private readonly carve: number;
  private readonly bias: number;
  private readonly engage: number;
  private readonly wedgeRadius: number;
  private readonly wedgeAccel: number;

  constructor(cfg: PhysicsConfig) {
    this.radius = cfg['sidecutRadius'] ?? 15;
    this.skid = cfg['edgeSkid'] ?? 0.44;
    this.carve = cfg['edgeCarve'] ?? 0.96;
    this.bias = cfg['gripBias'] ?? 0.24;
    this.engage = cfg['edgeEngageHigh'] ?? 0.3;
    this.wedgeRadius = cfg['wedgeRadius'] ?? 9;
    this.wedgeAccel = cfg['wedgeTurnAccel'] ?? 3.2;
  }

  /** Zakrivljenost (1/m) koju daje otklon `steer` >= 0 uz zadani rub i brzinu; cap je najveći hvat podloge. */
  curvature(steer: number, edge: number, v: number, cap: number): number {
    const theta = steer * lerp(this.skid, this.carve, edge);
    const hold = Math.min(cap, Math.tan(theta + this.bias * clamp(theta / 0.2, 0, 1))) * G / Math.max(1, v * v);
    const engaged = clamp(theta / this.engage, 0, 1) * edge;
    const carved = Math.min(1 / (this.radius * Math.cos(theta)), hold);
    const skidded = Math.min(hold * 0.85, 1 / 3.4);
    return lerp(skidded, carved, engaged);
  }

  steerFor(curve: number, edge: number, v: number, cap: number): number {
    const want = Math.abs(curve);
    let lo = 0; let hi = 1;
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (this.curvature(mid, edge, v, cap) < want) lo = mid; else hi = mid;
    }
    return curve < 0 ? -hi : hi;
  }

  wedgeSteer(curve: number, v: number): number {
    return clamp(curve / Math.min(1 / this.wedgeRadius, this.wedgeAccel / Math.max(1, v * v)), -1, 1);
  }
}

/** Najveći hvat (u g) za podlogu na kojoj skijaš stoji. */
export function gripOf(s: SkierState): number {
  return lerp(lerp(1.3, 0.8, s.surface.powder), 0.6, s.surface.ice);
}

/** Smjer gibanja (yaw); pri maloj brzini smjer skija. */
export function pathHeading(s: SkierState): number {
  if (s.speed < 1.5) return s.heading;
  return Math.atan2(-s.vel.x, -s.vel.z);
}

/** Zakrivljenost luka (+ udesno) koji iz trenutačnog smjera vodi kroz zadanu točku. */
export function pursuitCurve(s: SkierState, tx: number, tz: number): number {
  const dx = tx - s.pos.x; const dz = tz - s.pos.z;
  const d = Math.max(1.5, Math.hypot(dx, dz));
  const off = -wrapAngle(Math.atan2(-dx, -dz) - pathHeading(s));
  return 2 * Math.sin(clamp(off, -Math.PI / 2, Math.PI / 2)) / d;
}

/** Uočava stabla i druge prepreke na putu i predlaže zaobilaženje. */
export class Lookout {
  private readonly near: Obstacle[] = [];
  private timer = 0;
  private bias = 0;

  constructor(private readonly m: IMountain) {}

  /** Dodatna zakrivljenost za obilazak; 0 kad je put slobodan. Pretražuje svakih 0,15 s. */
  avoid(s: SkierState, dt: number): number {
    this.timer -= dt;
    if (this.timer > 0) return this.bias;
    this.timer = 0.15;
    this.bias = 0;
    if (s.speed < 1.5) return 0;
    const reach = clamp(s.speed * 1.9, 10, 36);
    const h = pathHeading(s);
    const fx = -Math.sin(h); const fz = -Math.cos(h);
    const n = this.m.obstacles(s.pos.x + fx * reach / 2, s.pos.z + fz * reach / 2, reach / 2, this.near);
    let first = Infinity;
    for (let i = 0; i < n; i++) {
      const o = this.near[i];
      if (!o || s.pos.y > o.y + o.height) continue;
      const dx = o.x - s.pos.x; const dz = o.z - s.pos.z;
      const along = dx * fx + dz * fz;
      const side = dx * -fz + dz * fx;
      const need = o.radius + 1.5;
      if (along < 0.5 || along >= first || Math.abs(side) > need) continue;
      first = along;
      // Prepreka je lijevo (side < 0) => obilazi se zdesna.
      this.bias = (side < 0 ? 1 : -1) * 2 * (need - Math.abs(side) + 0.4) / (along * along + 4);
    }
    return this.bias;
  }
}

/** Kretanje s mjesta: skije se prestupaju prema cilju, a štapovi guraju. Vraća istinu dok skijaš tek kreće. */
export class Launcher {
  private still = 0;

  drive(s: SkierState, wantHeading: number, dt: number, out: SkiInput): boolean {
    if (s.speed > 2.2) { this.still = 0; return false; }
    this.still += dt;
    const off = -wrapAngle(wantHeading - s.heading);
    clearInput(out);
    out.steer = Math.abs(off) < 0.12 ? 0 : clamp(off * 2, -1, 1);
    // Fizika nakon zaustavljanja traži da se skretanje nakratko pusti.
    if (this.still % 1.6 < 0.1 && s.speed < 0.2) out.steer = 0;
    out.pole = Math.abs(off) < 0.6 ? 1 : 0;
    return true;
  }
}

import type { IMountain, SkiInput, SkierState } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import type { RaceData } from '../shared/mountain-types';
import { racingLine, type Line } from './line';
import { clearInput, gripOf, Launcher, Lookout, pathHeading, pursuitCurve, Steering } from './pilot';
import { clamp, Drift, lerp, Random, wrapAngle } from './util';

export interface AiDriverOptions {
  mountain: IMountain;
  race: RaceData;
  cfg: PhysicsConfig;
  /** 0 početnik .. 1 vrhunski natjecatelj. */
  skill: number;
  seed: number;
  /** Startno mjesto u vlastitoj traci. */
  laneX: number;
  laneZ: number;
}

export interface AiDriver {
  /** Napredak po trkaćoj putanji u metrima. */
  readonly progress: number;
  drive(s: SkierState, dt: number, out: SkiInput): void;
}

/**
 * Računalni natjecatelj. Vozi istu fiziku kao igrač i proizvodi samo `SkiInput`; razlike u vještini dolaze iz razmaka
 * od motke, bočnog ubrzanja koje si dopusti, rada ruba, čučnja i pogrešaka, a nikad iz dodatne brzine.
 */
class RaceDriver implements AiDriver {
  private readonly line: Line;
  private readonly target: Float64Array;
  private readonly steering: Steering;
  private readonly lookout: Lookout;
  private readonly launcher = new Launcher();
  private readonly rng: Random;
  private readonly wander: Drift;
  private readonly nerves: Drift;
  private readonly skill: number;
  private readonly wanderSize: number;
  private s = 0;
  private i = 0;
  private slipLeft = 0;
  private nextSlip: number;
  private steer = 0;

  constructor(o: AiDriverOptions) {
    const k = clamp(o.skill, 0, 1);
    this.skill = k;
    this.rng = new Random(o.seed);
    this.wander = new Drift(this.rng, 2.4);
    this.nerves = new Drift(this.rng, 0.5);
    const kind = o.race.kind;
    const clearance = kind === 'slalom' ? lerp(1.3, 0.55, k) : kind === 'giant' ? lerp(2.4, 0.8, k) : lerp(4, 1.6, k);
    this.wanderSize = (kind === 'slalom' ? 0.35 : kind === 'giant' ? 0.9 : 1.6) * lerp(1, 0.15, k);
    this.line = racingLine(o.race, o.laneX, o.laneZ, clearance);
    this.target = speedProfile(this.line, lerp(3.4, 9.6, k), kind === 'slalom' ? lerp(6, 14, k) : kind === 'giant' ? lerp(8.5, 24, k) : lerp(13, 40, k), (kind === 'slalom' ? 0.35 : 1) * lerp(1.2, 3.2, k));
    this.steering = new Steering(o.cfg);
    this.lookout = new Lookout(o.mountain);
    this.nextSlip = this.rng.range(8, 20);
  }

  get progress(): number { return this.s; }

  drive(state: SkierState, dt: number, out: SkiInput): void {
    clearInput(out);
    const k = this.skill;
    const v = state.speed;
    this.s = Math.max(this.s, this.line.project(state.pos.x, state.pos.z, this.s));
    const wander = this.wander.update(dt) * this.wanderSize;
    const nerves = this.nerves.update(dt);
    if (state.mode === 'fallen') return;

    // Točka gledanja; brži skijaš gleda dalje, a preblizu bi izazvalo vijuganje.
    const ahead = 2.2 + v * lerp(0.55, 0.42, k);
    this.i = this.line.index(this.s + ahead, this.i);
    const h = this.line.heading(this.i);
    const tx = this.line.pointX(this.s + ahead, this.i) + Math.cos(h) * wander;
    const tz = this.line.pointZ(this.s + ahead, this.i) - Math.sin(h) * wander;
    if (this.launcher.drive(state, Math.atan2(-(tx - state.pos.x), -(tz - state.pos.z)), dt, out)) { this.steer = out.steer; return; }

    let curve = pursuitCurve(state, tx, tz) + this.lookout.avoid(state, dt);
    // Mala pogreška: na trenutak prekasno ili preslabo skrene.
    this.nextSlip -= dt;
    if (this.nextSlip <= 0) { this.nextSlip = lerp(7, 40, k) * this.rng.range(0.6, 1.4); this.slipLeft = lerp(0.35, 0.12, k); }
    if (this.slipLeft > 0) { this.slipLeft -= dt; curve *= 0.45; }

    const goal = this.goal(v);
    const over = v - goal;
    const cap = gripOf(state);
    const pull = Math.abs(curve) * v * v / 9.81;
    // Rub jača sa silom zavoja; prebrz skijaš ga otpusti i zavoj odvozi proklizavanjem, što koči.
    let edge = lerp(0.1, 0.55, k) + lerp(0.25, 0.6, k) * clamp(pull * 1.6, 0, 1);
    edge *= 1 - clamp(over / 5, 0, 0.6);
    out.edge = clamp(edge, 0, 1);

    const wedge = k < 0.35 && Math.abs(curve) < 0.05 ? clamp(over * 0.25, 0, 0.7) : 0;
    let want = wedge > 0.3 ? this.steering.wedgeSteer(curve, v) : this.steering.steerFor(curve, out.edge, v, cap);
    want += nerves * lerp(0.1, 0.02, k);
    // Vrijeme reakcije mišića.
    this.steer += (want - this.steer) * (1 - Math.exp(-dt / lerp(0.12, 0.04, k)));
    out.steer = clamp(this.steer, -1, 1);
    out.wedge = wedge;
    if (over > 0.4 && wedge === 0) out.brake = clamp((over - 0.4) * 0.28, 0, 0.55);
    const straight = Math.abs(curve) * v * v < 3.2;
    if (straight && over < -0.8 && k > 0.4) out.tuck = clamp(k * 1.25 - 0.2, 0, 1);
    if (over < -1 && v < 5.2) out.pole = 1;
  }

  /** Najmanja dopuštena brzina na idućih nekoliko desetinki sekunde (profil već sadrži zaustavni put). */
  private goal(v: number): number {
    const at = this.line.index(this.s + 0.15 * v, this.i);
    return this.target[at] ?? 10;
  }
}

/** Dopuštena brzina po putanji: v² = a/|κ|, pa natrag od cilja uz raspoloživo kočenje v0² = v1² + 2·a·ds. */
function speedProfile(line: Line, lateral: number, top: number, braking: number): Float64Array {
  const n = line.count;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0; let count = 0;
    for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) { sum += line.curve[j] ?? 0; count++; }
    out[i] = Math.min(top, Math.sqrt(lateral / Math.max(1e-4, Math.abs(sum / count))));
  }
  for (let i = n - 2; i >= 0; i--) {
    const next = out[i + 1] ?? top;
    const ds = (line.s[i + 1] ?? 0) - (line.s[i] ?? 0);
    out[i] = Math.min(out[i] ?? top, Math.sqrt(next * next + 2 * braking * ds));
  }
  return out;
}

export function createAiDriver(o: AiDriverOptions): AiDriver {
  return new RaceDriver(o);
}

/** Kut između smjera gibanja i zadanog smjera; za provjere i navijače. */
export function headingError(s: SkierState, heading: number): number {
  return wrapAngle(heading - pathHeading(s));
}

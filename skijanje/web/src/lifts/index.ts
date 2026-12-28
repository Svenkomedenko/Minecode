import type { Scene } from 'three';
import type { IMountain, LiftPrompt, LiftRide, Quality, SkierState, Vec3 } from '../shared/contracts';
import { boardingDistance, defaultGeometry, doorSide, type ExitPose, LiftLine, RideController, smooth } from './kinematics';
import { type LiftModels, LiftView } from './view';

export type { LiftModels } from './view';

export interface ILifts {
  /** `focus` je mjesto s kojeg se gleda (kamera); prema njemu se biraju detalji. */
  update(dt: number, focus: Vec3): void;
  readonly ride: LiftRide;
  /** Lift čiji je ulaz nadohvat, ako je igrač dovoljno spor. */
  prompt(pos: Vec3, speed: number): LiftPrompt | null;
  requestBoard(state: SkierState): boolean;
  /** Ukrcaj bez tipke kad igrač polako uđe na samu crtu; zvati svaki okvir. */
  autoBoard(state: SkierState): boolean;
  /** Odmah na vrh, iz bilo koje faze. */
  skip(): void;
  /** Prekid bez izlaska; igrača postavlja onaj tko prekida. */
  cancel(): void;
  /** Mjesto nastavka vožnje, točno jednom nakon završene ili preskočene vožnje. */
  takeExit(): ExitPose | null;
  /** Udaljenost do najbližeg stupa ili postaje. */
  nearestDistance(pos: Vec3): number;
  /** Predloženi dodatni zakret pogleda (rad) prema otvorenoj strani dok se vozi. */
  readonly lookHint: number;
  setNight(on: boolean): void;
  dispose(): void;
}

export interface LiftOptions { scene: Scene; mountain: IMountain; models: LiftModels; quality: Quality | 'auto' }

const PROMPT_RANGE = 13;
const PROMPT_SPEED = 7;
const AUTO_RANGE = 2.4;
const AUTO_SPEED = 3.5;
/** Tek kad se igrač odmakne, automatski se ukrcaj opet smije dogoditi. */
const AUTO_REARM = 14;

export function createLifts(o: LiftOptions): ILifts {
  return new Lifts(o);
}

class Lifts implements ILifts {
  lookHint = 0;
  private readonly lines: LiftLine[];
  private readonly rider: RideController;
  private readonly view: LiftView;
  private readonly found: LiftPrompt | null;
  /** Točke koje se čuju: x, y, z po stupu i postaji. */
  private readonly sources: Float64Array;
  private armed = true;

  constructor(o: LiftOptions) {
    const { mountain } = o;
    this.lines = mountain.data.lifts.map((d, i) => new LiftLine(d, defaultGeometry(d.kind), i * 7 + 3));
    this.rider = new RideController((x, z) => mountain.height(x, z));
    this.view = new LiftView(o.scene, mountain, this.lines, o.models, o.quality === 'auto' ? 'medium' : o.quality);
    const first = this.lines[0];
    this.found = first ? { lift: first.data, distance: Infinity } : null;
    const points: number[] = [];
    for (const { data } of this.lines) {
      for (const t of data.towers) points.push(t.x, t.y + t.height, t.z);
      for (const s of [data.bottomStation, data.topStation]) points.push(s.x, s.y + 3, s.z);
    }
    this.sources = Float64Array.from(points);
  }

  get ride(): LiftRide { return this.rider.ride; }

  update(dt: number, focus: Vec3): void {
    for (let i = 0; i < this.lines.length; i++) this.lines[i]!.update(dt);
    this.rider.update(dt);
    this.updateLook(dt);
    this.view.update(dt, focus, this.rider);
  }

  private updateLook(dt: number): void {
    const { line, ride } = this.rider;
    let target = 0;
    if (line && ride.phase === 'riding') target = -0.22 * doorSide(line) * smooth((ride.progress - 0.03) / 0.05) * (1 - smooth((ride.progress - 0.9) / 0.06));
    this.lookHint += (target - this.lookHint) * (1 - Math.exp(-dt * 0.8));
  }

  private closest(pos: Vec3): LiftLine | null {
    let best: LiftLine | null = null;
    let distance = Infinity;
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i]!;
      const d = boardingDistance(line.data, pos);
      if (d < distance) {
        distance = d;
        best = line;
      }
    }
    if (best && this.found) {
      this.found.lift = best.data;
      this.found.distance = distance;
    }
    return best;
  }

  prompt(pos: Vec3, speed: number): LiftPrompt | null {
    if (this.rider.active || speed > PROMPT_SPEED) return null;
    return this.closest(pos) && this.found && this.found.distance < PROMPT_RANGE ? this.found : null;
  }

  requestBoard(state: SkierState): boolean {
    if (this.rider.active || state.mode !== 'ski' || state.speed > PROMPT_SPEED) return false;
    const line = this.closest(state.pos);
    if (!line || !this.found || this.found.distance > PROMPT_RANGE) return false;
    this.armed = false;
    return this.rider.begin(line, state.pos, state.heading, state.speed);
  }

  autoBoard(state: SkierState): boolean {
    if (this.rider.active || !this.closest(state.pos) || !this.found) return false;
    const { lift, distance } = this.found;
    if (distance > AUTO_REARM) this.armed = true;
    const toMark = Math.hypot(lift.board.x - state.pos.x, lift.board.z - state.pos.z);
    if (!this.armed || toMark > AUTO_RANGE || state.speed > AUTO_SPEED) return false;
    return this.requestBoard(state);
  }

  skip(): void { this.rider.skip(); }

  cancel(): void { this.rider.cancel(); }

  takeExit(): ExitPose | null { return this.rider.takeExit(); }

  nearestDistance(pos: Vec3): number {
    const p = this.sources;
    let best = Infinity;
    for (let i = 0; i < p.length; i += 3) best = Math.min(best, Math.hypot(p[i]! - pos.x, p[i + 1]! - pos.y, p[i + 2]! - pos.z));
    return best;
  }

  setNight(on: boolean): void { this.view.setNight(on); }

  dispose(): void { this.view.dispose(); }
}

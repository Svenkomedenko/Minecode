import type { IMountain, ISkierSim, SkiInput, SkierState } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import type { PisteData } from '../shared/mountain-types';
import { AutoSkier } from './autoskier';
import { pisteLine, type Line } from './line';
import { clearInput, gripOf, Launcher, Lookout, pathHeading, Steering } from './pilot';
import { clamp, hashText, Random, wrapAngle } from './util';

export type FreeStyle = 'beginner' | 'child' | 'parallel' | 'carver' | 'racer';

interface StyleSpec {
  /** Ugodna brzina (m/s), odstupanje smjera u zavoju (rad) i duljina para zavoja (m). */
  speed: number; swing: number; wave: number;
  edge: number;
  /** Najmanji i najveći klin; 0 za paralelno skijanje. */
  wedge: number;
}

const STYLES: Readonly<Record<FreeStyle, StyleSpec>> = {
  beginner: { speed: 4.2, swing: 0.95, wave: 42, edge: 0, wedge: 0.5 },
  child: { speed: 5.2, swing: 0.4, wave: 34, edge: 0, wedge: 0.6 },
  parallel: { speed: 9, swing: 0.85, wave: 44, edge: 0.15, wedge: 0 },
  carver: { speed: 13, swing: 0.95, wave: 74, edge: 0.95, wedge: 0 },
  racer: { speed: 17, swing: 0.6, wave: 92, edge: 1, wedge: 0 },
};

/** Koliko se kojih stilova očekuje na stazi zadane težine. */
const MIX: Readonly<Record<PisteData['color'], readonly FreeStyle[]>> = {
  green: ['beginner', 'parallel', 'child', 'parallel', 'beginner', 'carver'],
  blue: ['parallel', 'carver', 'beginner', 'parallel', 'carver', 'parallel'],
  red: ['parallel', 'carver', 'parallel', 'racer'],
  black: ['parallel', 'carver', 'parallel'],
};

export interface FreeSkierDriver {
  readonly state: SkierState;
  readonly style: FreeStyle;
  /** Skijaš je na dnu i miruje; nakon nekoliko sekundi sam se vrati na početak staze. */
  readonly finished: boolean;
  update(dt: number): void;
  /** Premješta skijaša na udio 0..1 staze od vrha. */
  respawn(t: number): void;
}

/**
 * Skijaš iz publike: vijuga niz stazu povezanim zavojima svojeg stila. Smjer prati sinus po prijeđenom putu, pa su
 * zavoji okrugli i jednako dugi, a amplituda raste kad je prebrz: tako i pravi skijaši drže brzinu.
 */
class PisteSkier implements FreeSkierDriver {
  readonly style: FreeStyle;
  private readonly auto: AutoSkier;
  private readonly sim: ISkierSim;
  private readonly line: Line;
  private readonly spec: StyleSpec;
  private readonly steering: Steering;
  private readonly lookout: Lookout;
  private readonly launcher = new Launcher();
  private readonly rng: Random;
  private readonly lane: number;
  private readonly tempo: number;
  private readonly widths: Float64Array;
  private phase: number;
  private s = 0;
  private i = 0;
  private rest = 0;
  private want = 0;

  constructor(m: IMountain, cfg: PhysicsConfig, piste: PisteData, index: number, style: FreeStyle | undefined, sim: ISkierSim) {
    this.rng = new Random(hashText(piste.id) + index * 7919);
    const mix = MIX[piste.color];
    this.style = style ?? mix[Math.floor(this.rng.next() * mix.length)] ?? 'parallel';
    this.spec = STYLES[this.style];
    this.line = pisteLine(piste);
    this.steering = new Steering(cfg);
    this.lookout = new Lookout(m);
    this.lane = this.rng.range(-0.55, 0.55);
    this.tempo = this.rng.range(0.85, 1.15);
    this.phase = this.rng.range(0, 2 * Math.PI);
    this.widths = Float64Array.from(piste.line, (p) => p[2]);
    this.sim = sim;
    this.auto = new AutoSkier(sim, this);
    this.respawn((index * 0.381966 + this.rng.next() * 0.1) % 0.92);
  }

  get state(): SkierState { return this.sim.state; }
  get finished(): boolean { return this.rest > 0; }

  respawn(t: number): void {
    this.s = clamp(t, 0, 0.97) * this.line.length;
    this.i = this.line.index(this.s, this.i);
    this.rest = 0;
    const h = this.line.heading(this.i);
    const lat = this.lane * this.halfWidth();
    this.sim.reset(this.line.pointX(this.s, this.i) + Math.cos(h) * lat, this.line.pointZ(this.s, this.i) - Math.sin(h) * lat, h, t > 0.02 ? this.spec.speed * 0.6 : 0);
  }

  update(dt: number): void {
    this.auto.update(dt);
    if (this.s < this.line.length - 30 || (this.state.speed > 0.5 && this.s < this.line.length - 4)) return;
    this.rest += dt;
    if (this.rest > 9) this.respawn(0);
  }

  private halfWidth(): number {
    const k = Math.round(this.s / this.line.length * (this.widths.length - 1));
    return Math.max(3, (this.widths[k] ?? 20) / 2 - 4);
  }

  drive(state: SkierState, dt: number, out: SkiInput): void {
    clearInput(out);
    const spec = this.spec; const v = state.speed;
    this.s = Math.max(this.s, this.line.project(state.pos.x, state.pos.z, this.s));
    if (state.mode === 'fallen') return;
    if (this.s > this.line.length - 26) { out.brake = v > 1 ? 1 : 0; out.wedge = v > 1 ? 0 : 0.4; return; }

    const ahead = 4 + v * 0.8;
    this.i = this.line.index(this.s + ahead, this.i);
    const h = this.line.heading(this.i);
    const half = this.halfWidth();
    // Bočni pomak od osi: + je udesno od smjera staze.
    const at = this.line.index(this.s, this.i);
    const hx = this.line.heading(at);
    const lateral = (state.pos.x - this.line.pointX(this.s, at)) * Math.cos(hx) - (state.pos.z - this.line.pointZ(this.s, at)) * Math.sin(hx);
    const back = clamp((this.lane * half - lateral) / (half + 6), -0.7, 0.7);
    if (this.launcher.drive(state, wrapAngle(h - back), dt, out)) return;

    const speed = spec.speed * this.tempo;
    const over = clamp((v - speed) / speed, -0.6, 0.9);
    this.phase += 2 * Math.PI * v * dt / (spec.wave * this.tempo);
    const swing = clamp(spec.swing * (1 + 0.55 * over), 0.15, 1.25);
    const dodge = this.lookout.avoid(state, dt);
    // Ispred prepreke vijuganje prestaje, a skijaš se samo drži svoje trake; inače bi ga idući zavoj vratio prema njoj.
    const weave = dodge === 0 ? 1 : 0;
    const goal = wrapAngle(h - weave * swing * Math.sin(this.phase) - back);
    // Zakrivljenost iz promjene ciljnog smjera (derivacija sinusa) uz ispravak pogreške.
    const rate = weave * swing * Math.cos(this.phase) * 2 * Math.PI / (spec.wave * this.tempo);
    const error = -wrapAngle(goal - pathHeading(state));
    const curve = rate + error / Math.max(3, v * 0.5) + dodge * 1.5;

    out.edge = clamp(spec.edge * (1 - 0.7 * clamp(over, 0, 1)), 0, 1);
    if (spec.wedge > 0) out.wedge = clamp(spec.wedge * 0.7 + 0.12 * (v - speed), 0.25, 1);
    const steer = spec.wedge > 0 ? this.steering.wedgeSteer(curve, v) : this.steering.steerFor(curve, out.edge, v, gripOf(state));
    this.want += (steer - this.want) * (1 - Math.exp(-dt / 0.09));
    out.steer = clamp(this.want, -1, 1);
    if (over > 0.45 && spec.wedge === 0) out.brake = clamp((over - 0.45) * 0.9, 0, 0.4);
    if (v < Math.min(3.5, speed * 0.6)) { out.pole = spec.wedge > 0 ? 0.4 : 0.8; out.wedge = 0; }
  }
}

export function createPisteSkier(m: IMountain, cfg: PhysicsConfig, pisteId: string, index: number, style: FreeStyle | undefined, sim: ISkierSim): FreeSkierDriver {
  const piste = m.data.pistes.find((p) => p.id === pisteId);
  if (!piste) throw new Error(`Nepoznata staza: ${pisteId}`);
  return new PisteSkier(m, cfg, piste, index, style, sim);
}

import type { LiftRide, SkierState, SkiPose } from '../shared/contracts';
import { ANKLE_Y, ANKLE_Z, ARM_X, ARM_Y, bone, BONE_COUNT, FOREARM, HAND, POLE, SHIN, THIGH, UPPER_ARM } from './kostur';
import {
  clamp, cross, dot, euler, fromAxes, lerp, mixTo, mul, normalize, quat, type Quat, reject, set, smooth, transform, v3, type V3, wrapAngle,
} from './vektor';

/**
 * Položaj tijela iz stanja simulacije. Sve je u sustavu skijaša: ishodište na snijegu između skija,
 * x desno, y okomito gore, z natrag; korijen nosi samo položaj i smjer skija.
 *
 * Redoslijed: ciljne veličine stava -> kritično prigušene opruge -> zdjelica iznad oslonca -> trup -> noge i ruke inverznom kinematikom.
 */
const K = {
  knee: 0, ankle: 1, torso: 2, lean: 3, trunk: 4, twist: 5, headYaw: 6, headPitch: 7,
  lx: 8, ly: 9, lz: 10, rx: 11, ry: 12, rz: 13,
  // Smjer štapa od šake prema vrhu.
  lpx: 14, lpy: 15, lpz: 16, rpx: 17, rpy: 18, rpz: 19,
  elbow: 20, fall: 21, seat: 22, rise: 23, pitch: 24, tumble: 25, touch: 26,
} as const;
const COUNT = 27;

/** Brzine opruga (1/s): noge su brze jer upijaju teren, trup i glava miruju. */
const RATE = new Float64Array(COUNT).fill(9);
RATE[K.knee] = 13; RATE[K.ankle] = 13; RATE[K.torso] = 7; RATE[K.lean] = 14; RATE[K.trunk] = 9; RATE[K.twist] = 8;
RATE[K.headYaw] = 6; RATE[K.headPitch] = 6; RATE[K.elbow] = 7; RATE[K.seat] = 5; RATE[K.rise] = 10; RATE[K.pitch] = 12; RATE[K.touch] = 16;

const PELVIS = bone('pelvis'); const SPINE = bone('spine'); const CHEST = bone('chest'); const NECK = bone('neck'); const HEAD = bone('head');
interface Side { readonly k: -1 | 1; readonly upperArm: number; readonly foreArm: number; readonly hand: number; readonly thigh: number; readonly shin: number; readonly foot: number; readonly ski: number; readonly pole: number }
const LEFT: Side = {
  k: -1, upperArm: bone('upperArmL'), foreArm: bone('foreArmL'), hand: bone('handL'),
  thigh: bone('thighL'), shin: bone('shinL'), foot: bone('footL'), ski: bone('skiL'), pole: bone('poleL'),
};
const RIGHT: Side = {
  k: 1, upperArm: bone('upperArmR'), foreArm: bone('foreArmR'), hand: bone('handR'),
  thigh: bone('thighR'), shin: bone('shinR'), foot: bone('footR'), ski: bone('skiR'), pole: bone('poleR'),
};

const REACH = (THIGH + SHIN) * 0.992;
/** Visina zgloba kuka ispod zgloba zdjelice. */
const HIP_DROP = 0.025;
/** Visina očiju, njihov razmak od ishodišta ruku i bočni pomak u nagibu; isto kao u game/camera-rig.ts. */
const EYE = 1.66; const EYE_ABOVE = 0.71; const EYE_SWAY = 0.75;
/** Razmak skije od izračunate visine snijega (m). */
const CLEARANCE = 0.035;
/** Trajanje uboda štapa pri ulasku u zavoj. */
const PLANT_TIME = 0.5;

/** Obrnuti zakret mirnog položaja uda, izražen istim osima kao u `limb`. */
function restInverse(dx: number, dy: number, dz: number): Quat {
  const d = normalize(v3(dx, dy, dz));
  const q = fromAxes(quat(), v3(-d.x, -d.y, -d.z), reject(v3(0, 0, 1), d, 0, 0, 1));
  q.x = -q.x; q.y = -q.y; q.z = -q.z;
  return q;
}

const REST_THIGH = [restInverse(-0.005, -0.44, -0.012), restInverse(0.005, -0.44, -0.012)] as const;
const REST_SHIN = [restInverse(-0.005, -0.42, 0.042), restInverse(0.005, -0.42, 0.042)] as const;
const REST_ARM = [restInverse(-ARM_X, -ARM_Y, 0), restInverse(ARM_X, -ARM_Y, 0)] as const;

export interface PoseOptions { first: boolean; ride: LiftRide | null }

export class SkierPose {
  /** Po kosti: položaj (3) i kvaternion (4) u sustavu skijaša. */
  readonly bones = new Float32Array(BONE_COUNT * 7);
  /** Svjetski položaj i smjer korijena. */
  readonly root: V3 = v3();
  heading = 0;

  private readonly target = new Float64Array(COUNT);
  private readonly value = new Float64Array(COUNT);
  private readonly speed = new Float64Array(COUNT);
  private fresh = true;
  private time: number;
  private plant = 0;
  private plantSide = 1;
  private lastLean = 0;
  private tumbleAngle = 0;
  private fallRate = 4.2;
  private first = false;
  private crouch = 0;
  private readonly base = v3();
  private readonly mood = { moving: 0, tuck: 0, wedge: 0, air: 0, powder: 0, stop: 0, tilt: 0, plant: 0, push: 0, reachOut: 0, phase: 0 };
  private lastFeet: V3 = v3();

  // Radni vektori: položaj se računa svaki okvir za do dvadeset skijaša, pa se ništa ne alocira.
  private readonly skiPos = [v3(), v3()] as const;
  private readonly skiRot = [quat(), quat()] as const;
  private readonly ankle = [v3(), v3()] as const;
  private readonly hip = [v3(), v3()] as const;
  private readonly pelvis = v3(); private readonly qPelvis = quat();
  private readonly chest = v3(); private readonly qChest = quat();
  private readonly at = v3(); private readonly q = quat(); private readonly q2 = quat();
  private readonly dir = v3(); private readonly bend = v3(); private readonly mid = v3(); private readonly part = v3();
  private readonly y = v3(); private readonly z = v3(); private readonly grip = v3(); private readonly poleDir = v3();
  private readonly n = v3(); private readonly f = v3(); private readonly r = v3();

  constructor(seed = 0) { this.time = seed * 7.3; }

  /** Sljedeće osvježavanje skače ravno u ciljni položaj, bez opruga (nakon premještanja igrača). */
  reset(): void { this.fresh = true; }

  update(dt: number, s: SkierState, o: PoseOptions): void {
    this.time += dt;
    const ride = o.ride && o.ride.phase !== 'none' ? o.ride : null;
    const from = ride ? ride.feet : s.pos;
    // Premještanje (novi start, ustajanje) ne smije razvući tijelo preko planine.
    if (Math.abs(from.x - this.root.x) + Math.abs(from.z - this.root.z) > 12) this.fresh = true;
    set(this.root, from.x, from.y, from.z);
    this.heading = ride ? ride.heading : s.heading;
    this.first = o.first && !ride;
    this.crouch = s.crouch;
    this.aim(dt, s, ride, o.first);
    this.settle(dt);
    this.solve(s, ride);
  }

  private aim(dt: number, s: SkierState, ride: LiftRide | null, first: boolean): void {
    const g = this.target; const t = this.time;
    const sin = Math.sin(this.heading); const cos = Math.cos(this.heading);
    const speed = ride ? 0 : s.speed;
    const moving = smooth(speed, 0.4, 2.5); const fast = smooth(speed, 6, 16);
    const air = s.mode === 'air' && !ride ? smooth(s.airTime, 0.03, 0.2) : 0;
    const powder = s.surface.powder * moving * (1 - air);
    const tuck = s.tuck * (1 - air); const wedge = s.wedge;
    const lean = clamp(s.lean, -1, 1); const turn = Math.abs(lean);
    const across = s.vel.x * cos - s.vel.z * sin; const along = -s.vel.x * sin - s.vel.z * cos;
    // Kut brzine prema skijama, + lijevo; pri kočenju je blizu pravog kuta.
    const drift = ride || speed < 0.6 ? 0 : clamp(Math.atan2(-across, Math.abs(along) + 0.05), -1.4, 1.4) * smooth(speed, 0.6, 3);
    const stop = smooth(Math.abs(drift), 0.45, 1.1) * s.skid * (1 - air);
    const edge = (s.left.edge + s.right.edge) / 2;

    let knee = 0.34 + 0.38 * moving + 0.08 * fast + 0.12 * turn;
    let ankle = 0.15 + 0.17 * moving + 0.03 * fast;
    let torso = 0.12 + 0.30 * moving + 0.10 * fast;
    knee = lerp(knee, 0.52, wedge * 0.8); torso = lerp(torso, 0.34, wedge * 0.7);
    knee = lerp(knee, 1.02, stop); torso = lerp(torso, 0.42, stop);
    knee += powder * (0.18 + 0.30 * Math.sin(s.distance * 0.75));
    knee += 0.035 * fast * Math.sin(t * 13) * (1 - tuck);
    knee = lerp(knee, 1.40, s.crouch * 0.85 * (1 - air)); ankle = lerp(ankle, 0.42, s.crouch); torso = lerp(torso, 0.78, s.crouch * 0.8);
    knee = lerp(knee, 1.66, tuck); ankle = lerp(ankle, 0.46, tuck); torso = lerp(torso, 1.24, tuck);
    if (!ride && s.mode === 'ski') knee += clamp((s.load - 1) * 0.42, -0.22, 0.65) * (1 - 0.5 * tuck);

    // Prijelaz iz zavoja u zavoj: tijelo se kratko podigne, a štap ubode na novoj unutarnjoj strani.
    if (this.lastLean * lean < 0 && Math.abs(s.lean - this.lastLean) < 0.5 && speed > 3 && speed < 19 && this.plant <= 0
      && tuck < 0.3 && wedge < 0.3 && air === 0 && s.mode === 'ski' && s.crouch < 0.5) {
      this.plant = PLANT_TIME; this.plantSide = lean > 0 ? 1 : -1;
    }
    if (Math.abs(lean) > 0.015) this.lastLean = lean;
    this.plant = Math.max(0, this.plant - dt);
    const plant = this.plant > 0 ? Math.sin(Math.PI * (1 - this.plant / PLANT_TIME)) : 0;
    knee -= 0.20 * plant;

    // Dvostruki odguraj: ruke naprijed, ubod, guranje trupom, pa povratak.
    const phase = ride ? 0 : s.polePhase;
    const push = phase > 0 ? smooth(phase, 0.10, 0.52) * (1 - smooth(phase, 0.62, 0.95)) : 0;
    const reachOut = phase > 0 ? 1 - smooth(phase, 0.12, 0.5) + smooth(phase, 0.8, 1) * 0.6 : 0;
    knee += 0.42 * push - 0.12 * reachOut; torso += 0.62 * push;

    if (air > 0) {
      const gather = smooth(s.airTime, 0.25, 0.7) * smooth(s.vel.y, -9, -1);
      knee = lerp(knee, 0.48 + 0.95 * gather, air); ankle = lerp(ankle, 0.16 + 0.14 * gather, air); torso = lerp(torso, 0.30 + 0.30 * gather, air);
    }
    g[K.knee] = clamp(knee, 0.08, 2.1); g[K.ankle] = clamp(ankle, 0.02, 0.5); g[K.torso] = torso;

    // Tijelo se naginje kao klatno, a trup ostaje uspravniji: kut između njih je angulacija.
    const brakeLean = -Math.sign(across) * stop * 0.34 * smooth(speed, 1, 6);
    const tilt = lean + brakeLean;
    const angulation = clamp(0.30 * tilt + 0.22 * (edge - tilt), -0.42, 0.42) * (1 - 0.6 * tuck) * (1 - wedge);
    g[K.lean] = tilt + 0.35 * angulation + 0.05 * wedge * clamp(-lean * 2, -1, 1);
    g[K.trunk] = tilt - angulation;
    // Ramena gledaju niz padinu i prema vanjskoj skiji.
    const fallLine = Math.hypot(s.normal.x, s.normal.z) > 0.05 ? wrapAngle(Math.atan2(-s.normal.x, -s.normal.z) - this.heading) : 0;
    const down = clamp(fallLine, -1.2, 1.2) * (Math.abs(fallLine) < 2.4 ? 1 : 0) * smooth(speed, 1.5, 6);
    g[K.twist] = ride ? 0 : clamp((0.30 * down + 0.26 * tilt + 0.75 * drift * stop) * (1 - 0.8 * tuck) * (1 - 0.6 * wedge) * (1 - air), -1, 1);
    const idle = 1 - moving;
    const glance = Math.sin(t * 0.37 + 1.3 * Math.sin(t * 0.13)) * smooth(Math.abs(Math.sin(t * 0.21)), 0.35, 0.8);
    g[K.headYaw] = clamp(-0.45 * tilt + 0.8 * drift, -1, 1) + idle * glance * 0.75;
    g[K.headPitch] = lerp(0.06, 0.18, moving) - 0.10 * tuck + idle * 0.06 * Math.sin(t * 0.5) + 0.12 * air;
    g[K.pitch] = this.slope(s, ride, dt);

    const m = this.mood;
    m.moving = moving; m.tuck = tuck; m.wedge = wedge; m.air = air; m.powder = powder; m.stop = stop;
    m.tilt = tilt; m.plant = plant; m.push = push; m.reachOut = reachOut; m.phase = phase;
    this.aimHands(s, first);

    // Pad: kotrljanje dok traje brzina, zatim sjed s jednom rukom u snijegu.
    const fallen = s.mode === 'fallen' && !ride;
    g[K.fall] = fallen ? 1 : 0;
    this.fallRate = fallen ? 11 : 4.2;
    const roll = fallen ? smooth(s.speed, 2, 7) : 0;
    g[K.tumble] = roll;
    if (fallen) this.tumbleAngle += dt * Math.min(8, s.speed * 0.62) * roll;
    const turnEnd = Math.ceil(this.tumbleAngle / (Math.PI * 2)) * Math.PI * 2;
    // Kotrljanje uvijek završi na nogama, inače bi se skijaš u sjed vratio kroz snijeg.
    if (roll < 0.35) this.tumbleAngle = turnEnd - (turnEnd - this.tumbleAngle) * Math.exp(-5 * dt);
    if (this.tumbleAngle >= turnEnd - 0.002) this.tumbleAngle = 0;

    g[K.seat] = ride && ride.seated ? 1 : 0;
    if (ride) this.aimRide(ride, t);
  }

  private aimHands(s: SkierState, first: boolean): void {
    const g = this.target; const t = this.time; const m = this.mood;
    const breathe = 0.008 * Math.sin(t * 1.7) * (1 - m.moving);
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? -1 : 1; const h = i === 0 ? K.lx : K.rx; const p = i === 0 ? K.lpx : K.rpx;
      // Unutarnja ruka zavoja je niže, vanjska u visini ramena i šire.
      const inner = clamp(k * m.tilt * 1.6, -1, 1);
      let x = lerp(0.33, 0.36, m.moving) - 0.07 * inner; let y = lerp(0.02, 0.13, m.moving) - 0.10 * inner + breathe; let f = lerp(0.24, 0.43, m.moving) + 0.03 * inner;
      let px = 0.16; let py = lerp(-1, -0.72, m.moving); let pf = lerp(0.02, -0.72, m.moving);
      x += 0.07 * m.powder + 0.05 * m.stop; y += 0.12 * m.powder + 0.08 * m.stop + 0.02 * m.wedge;
      if (first) { y += 0.17 * m.moving; f += 0.08; x -= 0.02; }
      if (m.phase > 0) {
        const w = Math.max(m.push, m.reachOut);
        x = lerp(x, 0.30, w);
        y = lerp(y, 0.40, m.reachOut); f = lerp(f, 0.58, m.reachOut);
        y = lerp(y, -0.02, m.push); f = lerp(f, -0.34, m.push);
        px = 0.08; py = lerp(-0.96, -0.55, m.push); pf = lerp(-0.22, -0.84, m.push);
      }
      if (m.plant > 0 && k === this.plantSide) {
        f = lerp(f, 0.55, m.plant); y = lerp(y, 0.10, m.plant);
        const swing = 1 - this.plant / PLANT_TIME;
        px = lerp(px, 0.10, m.plant); py = lerp(py, -0.96, m.plant); pf = lerp(pf, 0.42 - 0.75 * swing, m.plant);
      }
      x = lerp(x, 0.075, m.tuck); y = lerp(y, first ? 0.38 : 0.16, m.tuck); f = lerp(f, 0.66, m.tuck);
      px = lerp(px, 0.17, m.tuck); py = lerp(py, -0.10, m.tuck); pf = lerp(pf, -1, m.tuck);
      if (m.air > 0) {
        const flap = 0.05 * Math.sin(t * 5 + k);
        x = lerp(x, 0.50, m.air); y = lerp(y, 0.24 + flap, m.air); f = lerp(f, 0.30, m.air);
        px = lerp(px, 0.25, m.air); py = lerp(py, -0.6, m.air); pf = lerp(pf, -0.75, m.air);
      }
      g[h] = x * k; g[h + 1] = y; g[h + 2] = -f;
      g[p] = px * k; g[p + 1] = py; g[p + 2] = -pf;
    }
    g[K.elbow] = 1 - 0.85 * m.tuck;
    // Vrh smije dotaknuti snijeg samo kad se njime stvarno upire.
    g[K.touch] = Math.max(m.plant, m.push, 1 - m.moving, s.mode === 'fallen' ? 1 : 0);
  }

  private hands(lx: number, ly: number, lf: number, rx: number, ry: number, rf: number): void {
    const g = this.target;
    g[K.lx] = lx; g[K.ly] = ly; g[K.lz] = -lf; g[K.rx] = rx; g[K.ry] = ry; g[K.rz] = -rf;
  }

  private poles(x: number, y: number, f: number): void {
    const g = this.target;
    g[K.lpx] = -x; g[K.lpy] = y; g[K.lpz] = -f; g[K.rpx] = x; g[K.rpy] = y; g[K.rpz] = -f;
  }

  private val(i: number): number { return this.value[i] ?? 0; }

  private aimRide(ride: LiftRide, t: number): void {
    const g = this.target;
    if (ride.seated) {
      g[K.torso] = 0.02; this.hands(-0.17, 0.17, 0.36, 0.17, 0.17, 0.36); this.poles(0.10, -0.62, 0.78); g[K.touch] = 0;
      g[K.headPitch] = 0.10 + 0.05 * Math.sin(t * 0.4);
    } else if (ride.lift?.kind === 'tbar' && ride.phase === 'riding') {
      // Sidro vuče ispod zdjelice: tijelo je blago zavaljeno, jedna ruka drži motku, druga oba štapa.
      g[K.torso] = -0.02; g[K.knee] = 0.42; g[K.ankle] = 0.12;
      this.hands(-0.30, 0.02, 0.22, 0.14, 0.30, 0.20); this.poles(0.22, -0.72, -0.70); g[K.touch] = 0;
    } else {
      g[K.touch] = 1;
    }
  }

  /** Nagib skija; na vučnici ga daje put stopala jer fizika tada miruje. */
  private slope(s: SkierState, ride: LiftRide | null, dt: number): number {
    if (!ride) return s.pitch;
    const dx = ride.feet.x - this.lastFeet.x; const dy = ride.feet.y - this.lastFeet.y; const dz = ride.feet.z - this.lastFeet.z;
    set(this.lastFeet, ride.feet.x, ride.feet.y, ride.feet.z);
    const flat = Math.hypot(dx, dz);
    if (ride.seated || ride.lift?.kind === 'gondola' || flat < 0.2 * dt || flat > 1.5) return 0;
    return clamp(Math.atan2(dy, flat), -0.6, 0.6);
  }

  private settle(dt: number): void {
    const { target, value, speed } = this;
    if (this.fresh) {
      value.set(target); speed.fill(0);
      this.fresh = false;
      return;
    }
    const h = Math.min(dt, 0.1);
    for (let i = 0; i < COUNT; i++) {
      // Točno rješenje kritično prigušene opruge: stabilno i pri rijetkom osvježavanju daleke publike.
      const w = i === K.fall ? this.fallRate : RATE[i] ?? 9;
      const e = Math.exp(-w * h); const x = (value[i] ?? 0) - (target[i] ?? 0); const v = speed[i] ?? 0;
      const j = v + w * x;
      value[i] = (target[i] ?? 0) + (x + j * h) * e;
      speed[i] = (v - w * j * h) * e;
    }
  }

  private solve(s: SkierState, ride: LiftRide | null): void {
    const fall = clamp(this.val(K.fall), 0, 1); const seat = clamp(this.val(K.seat), 0, 1); const tumble = clamp(this.val(K.tumble), 0, 1);
    const pitch = this.val(K.pitch); const roll = ride ? 0 : s.roll;
    // Ravnina snijega u sustavu skijaša.
    set(this.f, 0, Math.sin(pitch), -Math.cos(pitch)); set(this.r, Math.cos(roll), -Math.sin(roll), 0);
    normalize(cross(this.n, this.r, this.f)); normalize(cross(this.r, this.f, this.n));

    this.placeSki(0, -1, s.left, s, ride, fall, seat); this.placeSki(1, 1, s.right, s, ride, fall, seat);

    // Oslonac je bliže opterećenoj skiji; zdjelica stoji iznad njega u ravnini noge zadanih kutova.
    const wr = ride ? 0.5 : clamp(0.5 + (s.right.load - 0.5) * 1.5, 0.15, 0.85);
    const [al, ar] = this.ankle;
    const knee = this.val(K.knee); const ankle = this.val(K.ankle);
    const up = SHIN * Math.cos(ankle) + THIGH * Math.cos(knee - ankle) + HIP_DROP;
    const ahead = SHIN * Math.sin(ankle) - THIGH * Math.sin(knee - ankle) + 0.02;
    const lean = this.val(K.lean); const tip = pitch * 0.88;
    const sl = Math.sin(lean); const cl = Math.cos(lean); const st = Math.sin(tip); const ct = Math.cos(tip);
    const p = this.pelvis;
    set(p, lerp(al.x, ar.x, wr) + sl * up, lerp(al.y, ar.y, wr) + cl * ct * up + st * ahead, lerp(al.z, ar.z, wr) + cl * st * up - ct * ahead);
    // Sjed na vučnici i sjed u snijegu nakon pada zadani su izravno.
    if (seat > 0) mixTo(p, 0, 0.585, 0.52, seat);
    const sit = fall * (1 - tumble);
    if (fall > 0) mixTo(p, 0.02, lerp(0.17, 0.42, tumble), 0.10, fall);

    const forward = lerp(lerp(this.val(K.torso), -0.10, sit), 0.75, tumble * fall) - tip * 0.75 * (1 - fall) * (1 - seat);
    const trunk = this.val(K.trunk) * (1 - fall); const twist = this.val(K.twist) * (1 - fall);
    euler(this.qPelvis, twist * 0.35, lerp(lean, trunk, 0.65) * (1 - fall), forward * 0.62);
    // Zglob kuka ne smije biti dalje od gležnja nego što je noga duga.
    for (let pass = 0; pass < 3; pass++) {
      for (const side of SIDES) {
        const i = side.k < 0 ? 0 : 1; const h = this.hip[i]; const b = this.ankle[i];
        transform(h, p, this.qPelvis, 0.095 * side.k, -HIP_DROP, 0);
        set(this.dir, b.x - h.x, b.y - h.y, b.z - h.z);
        const d = Math.sqrt(dot(this.dir, this.dir));
        if (d > REACH) { const e = (d - REACH) / d; mixTo(p, p.x + this.dir.x, p.y + this.dir.y, p.z + this.dir.z, e); }
      }
    }
    this.write(PELVIS, p, this.qPelvis);
    const q = this.q; const at = this.at;
    transform(at, p, this.qPelvis, 0, 0.10, 0.005);
    this.write(SPINE, at, euler(q, twist * 0.65, lerp(lean, trunk, 0.85) * (1 - fall), forward * 0.92));
    transform(this.chest, at, q, 0, 0.16, 0.005);
    const breathe = 0.012 * Math.sin(this.time * 1.7);
    this.write(CHEST, this.chest, euler(this.qChest, twist, trunk, forward * 1.16 + breathe));
    const hy = this.val(K.headYaw) * (1 - fall * 0.7); const hp = this.val(K.headPitch);
    transform(at, this.chest, this.qChest, 0, 0.23, 0.002);
    this.write(NECK, at, euler(q, lerp(twist, hy, 0.5), trunk * 0.55, lerp(forward, hp, 0.45)));
    transform(at, at, q, 0, 0.10, -0.012);
    this.write(HEAD, at, euler(q, hy, trunk * 0.22, hp + 0.35 * sit * Math.sin(this.time * 0.9) * 0.3));

    for (const side of SIDES) {
      const i = side.k < 0 ? 0 : 1;
      transform(this.hip[i], p, this.qPelvis, 0.095 * side.k, -HIP_DROP, 0);
      this.leg(side, i, sit);
      this.arm(side, i, twist, trunk, fall, tumble);
    }
    if (fall > 0.001 && this.tumbleAngle > 0) this.spinAll();
  }

  /** Skija iz simulacije, odnosno viseća na sjedalu ili ispružena ispred tijela u snijegu. */
  private placeSki(i: 0 | 1, k: -1 | 1, o: SkiPose, s: SkierState, ride: LiftRide | null, fall: number, seat: number): void {
    const pos = this.skiPos[i]; const rot = this.skiRot[i];
    const { n, f, r, y, z } = this;
    let yaw = 0; let edge = 0;
    if (ride) {
      set(pos, 0.115 * k * r.x, 0.115 * k * r.y, 0);
    } else {
      const dx = o.pos.x - s.pos.x; const dz = o.pos.z - s.pos.z;
      const sin = Math.sin(this.heading); const cos = Math.cos(this.heading);
      set(pos, dx * cos - dz * sin, clamp(o.pos.y - s.pos.y, -1, 1), dx * sin + dz * cos);
      yaw = wrapAngle(o.heading - this.heading); edge = o.edge;
    }
    if (fall > 0) {
      const kick = Math.sin(this.time * 9 + k) * 0.12 * (this.value[K.tumble] ?? 0);
      const x = (0.17 + kick) * k; const fz = 0.56 + kick * 0.5;
      mixTo(pos, r.x * x + f.x * fz, r.y * x + f.y * fz + 0.03, r.z * x + f.z * fz, fall);
      yaw = lerp(yaw, -0.10 * k + kick, fall); edge = lerp(edge, 0.12 * k, fall);
    }
    // z skije je natrag; prvo zakret u ravnini snijega, zatim rubljenje oko uzdužne osi.
    const sy = Math.sin(yaw); const cy = Math.cos(yaw);
    set(z, -(f.x * cy - r.x * sy), -(f.y * cy - r.y * sy), -(f.z * cy - r.z * sy));
    const swing = seat * (0.07 + 0.05 * Math.sin(this.time * 1.1 + k * 0.7));
    if (seat > 0) { z.y -= swing; normalize(z); }
    cross(y, n, z); normalize(y);
    // y je sada desna os skije; nagnuta normala dobiva se njezinom rotacijom.
    const se = Math.sin(edge); const ce = Math.cos(edge);
    set(this.part, n.x * ce + y.x * se, n.y * ce + y.y * se, n.z * ce + y.z * se);
    reject(this.part, z, 0, 1, 0);
    fromAxes(rot, this.part, z);
    // Skija stoji na rubu, ne na sredini plohe. Nacrtani teren odstupa od točne visine za koji centimetar i bez podizanja prekrije skije.
    const lift = 0.034 * Math.abs(se) + (ride?.seated ? 0 : CLEARANCE);
    set(pos, pos.x + n.x * lift, pos.y + n.y * lift, pos.z + n.z * lift);
    transform(this.ankle[i], pos, rot, 0, ANKLE_Y, ANKLE_Z);
    this.write(k < 0 ? LEFT.ski : RIGHT.ski, pos, rot);
  }

  /** Dvije kosti između `from` i `to`; `bend` je strana na koju se zglob lomi. Vraća zglob u `mid`. */
  private joint(from: V3, to: V3, l1: number, l2: number): void {
    const d = set(this.dir, to.x - from.x, to.y - from.y, to.z - from.z);
    const len = clamp(Math.sqrt(dot(d, d)), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9995);
    normalize(d);
    reject(this.bend, d, 0, 0, -1);
    const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    set(this.mid, from.x + d.x * a + this.bend.x * h, from.y + d.y * a + this.bend.y * h, from.z + d.z * a + this.bend.z * h);
  }

  /** Kost od `from` prema `to`; `back` je smjer koji u mirnom položaju gleda natrag (+z). */
  private limb(index: number, from: V3, to: V3, back: V3, sign: number, rest: Quat): void {
    const { y, z } = this;
    normalize(set(y, from.x - to.x, from.y - to.y, from.z - to.z));
    reject(set(z, back.x * sign, back.y * sign, back.z * sign), y, 0, 0, 1);
    this.write(index, from, mul(this.q2, fromAxes(this.q2, y, z), rest));
  }

  private leg(side: Side, i: 0 | 1, sit: number): void {
    const rot = this.skiRot[i]; const { bend } = this;
    // Koljeno ide preko prstiju; u sjedu prema gore.
    transform(bend, ORIGIN, rot, 0.10 * side.k, 0.15 + 0.9 * sit, -1);
    this.joint(this.hip[i], this.ankle[i], THIGH, SHIN);
    this.limb(side.thigh, this.hip[i], this.mid, bend, -1, REST_THIGH[i]);
    this.limb(side.shin, this.mid, this.ankle[i], bend, -1, REST_SHIN[i]);
    this.write(side.foot, this.ankle[i], rot);
  }

  private arm(side: Side, i: 0 | 1, twist: number, trunk: number, fall: number, tumble: number): void {
    const a = this.value; const k = side.k; const n = this.n;
    const h = k < 0 ? K.lx : K.rx; const pi = k < 0 ? K.lpx : K.rpx;
    const { grip, poleDir, at, part, bend, q } = this;
    transform(at, this.chest, this.qChest, 0.185 * k, 0.175, -0.005);
    // Ruke prate ramena, ali ne puni nagib trupa: šake ostaju ispred tijela.
    euler(q, twist * 0.8, trunk * (this.first ? 0.4 : 0.75), -(a[K.pitch] ?? 0) * 0.55);
    const base = set(this.base, this.pelvis.x, this.pelvis.y, this.pelvis.z);
    if (this.first) {
      // U prvom licu trup je skriven pa ruke vise o kameri; niže rame spušta lakat i kraj rukava izvan slike.
      const tuck = this.mood.tuck;
      mixTo(base, EYE_SWAY * Math.sin(this.val(K.lean)), EYE - EYE_ABOVE - 0.52 * tuck - 0.28 * this.crouch, 0, 1 - fall);
      transform(at, base, q, lerp(0.25, 0.20, tuck) * k, lerp(0.20, 0.26, tuck), lerp(0.10, -0.04, tuck));
    }
    transform(grip, base, q, a[h] ?? 0, a[h + 1] ?? 0, a[h + 2] ?? 0);
    set(poleDir, a[pi] ?? 0, a[pi + 1] ?? -1, a[pi + 2] ?? 0);
    if (fall > 0) {
      const flail = 0.22 * tumble * Math.sin(this.time * 7 + k * 2);
      // Desna ruka u snijegu iza tijela, lijeva na koljenu; pri kotrljanju obje široko.
      const sx = k > 0 ? 0.40 : -0.24; const sy = k > 0 ? -0.05 : 0.30; const sz = k > 0 ? 0.24 : -0.38;
      const p = this.pelvis;
      mixTo(grip, p.x + lerp(sx, 0.55 * k, tumble), p.y + lerp(sy, 0.35 + flail, tumble), p.z + lerp(sz, -0.25 + flail, tumble), fall);
      mixTo(poleDir, k > 0 ? 0.75 : -0.65, k > 0 ? 0.02 : -0.25, k > 0 ? 0.45 : -0.75, fall);
    }
    // Laktovi vise prema dolje i van i kad je trup vodoravan.
    const spread = this.val(K.elbow);
    transform(part, ORIGIN, q, (0.10 + 0.63 * spread) * k, -0.75, 0.10 + 0.45 * spread);
    normalize(poleDir);
    // Vrh štapa ostaje iznad snijega ili ga točno dotiče kad se njime upire.
    const height = dot(grip, n); const touch = clamp(a[K.touch] ?? 0, 0, 1) * (1 - (a[K.seat] ?? 0));
    const deepest = clamp((height - lerp(0.09, -0.02, touch)) / POLE, 0.03, 0.999); const down = -dot(poleDir, n);
    if ((a[K.seat] ?? 0) < 0.5 && (down > deepest)) {
      set(poleDir, poleDir.x + n.x * down, poleDir.y + n.y * down, poleDir.z + n.z * down);
      if (dot(poleDir, poleDir) < 1e-4) set(poleDir, 0.12 * k, 0, 1);
      reject(poleDir, n, 0, 0, 1);
      const flat = Math.sqrt(1 - deepest * deepest);
      set(poleDir, poleDir.x * flat - n.x * deepest, poleDir.y * flat - n.y * deepest, poleDir.z * flat - n.z * deepest);
    }
    // Najprije približno s krutom šakom, zatim točno do zapešća: šaka je okomita na dršku.
    set(bend, part.x, part.y, part.z);
    this.joint(at, grip, UPPER_ARM, FOREARM + HAND);
    const d = set(this.dir, grip.x - this.mid.x, grip.y - this.mid.y, grip.z - this.mid.z);
    normalize(d);
    const fx = d.x; const fy = d.y; const fz = d.z;
    reject(d, poleDir, 0, 0, -1);
    set(this.y, -d.x, -d.y, -d.z);
    this.write(side.pole, grip, mul(q, fromAxes(q, this.y, poleDir), REST_ARM[i]));
    // Držak se u šaci malo nakosi, pa zapešće preuzima samo dio kuta između podlaktice i štapa.
    mixTo(d, fx, fy, fz, 0.5 + 0.45 * this.mood.tuck); normalize(d);
    set(this.y, -d.x, -d.y, -d.z);
    reject(poleDir, d, 0, 0, 1);
    mul(q, fromAxes(q, this.y, poleDir), REST_ARM[i]);
    set(grip, grip.x - d.x * HAND, grip.y - d.y * HAND, grip.z - d.z * HAND);
    this.write(side.hand, grip, q);
    set(bend, part.x, part.y, part.z);
    this.joint(at, grip, UPPER_ARM, FOREARM);
    this.limb(side.upperArm, at, this.mid, bend, 1, REST_ARM[i]);
    this.limb(side.foreArm, this.mid, grip, bend, 1, REST_ARM[i]);
  }

  /** Kotrljanje cijelog tijela, podignuto toliko da ništa ne prođe kroz snijeg. */
  private spinAll(): void {
    const { q, at, bones } = this;
    euler(q, 0.5 * Math.sin(this.tumbleAngle * 0.5), 0.35 * Math.sin(this.tumbleAngle), this.tumbleAngle);
    set(this.part, 0, 0.45, 0);
    let low = 0;
    for (let b = 0; b < BONE_COUNT; b++) {
      const j = b * 7;
      transform(at, this.part, q, bones[j] ?? 0, (bones[j + 1] ?? 0) - 0.45, bones[j + 2] ?? 0);
      const r = this.q2;
      r.x = bones[j + 3] ?? 0; r.y = bones[j + 4] ?? 0; r.z = bones[j + 5] ?? 0; r.w = bones[j + 6] ?? 1;
      this.write(b, at, mul(r, q, r));
      low = Math.min(low, dot(at, this.n) - 0.10);
    }
    for (let b = 0; b < BONE_COUNT; b++) bones[b * 7 + 1] = (bones[b * 7 + 1] ?? 0) - low;
  }

  private write(b: number, p: V3, q: Quat): void {
    const o = this.bones; const j = b * 7;
    o[j] = p.x; o[j + 1] = p.y; o[j + 2] = p.z; o[j + 3] = q.x; o[j + 4] = q.y; o[j + 5] = q.z; o[j + 6] = q.w;
  }
}

const SIDES = [LEFT, RIGHT] as const;
const ORIGIN: Readonly<V3> = v3();

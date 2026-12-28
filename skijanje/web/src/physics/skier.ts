import type { FallReason, IMountain, ISkierSim, Obstacle, SkiInput, SkiPose, SkierMode, SkierState, SurfaceSample, Vec3 } from '../shared/contracts';
import type { PhysicsConfig } from '../shared/physics-config';
import { readConstants, type Constants } from './constants';
import { clamp, cleanInput, lerp, smooth, wrapAngle } from './scalar';

/**
 * Model skijaša. Ista se datoteka prevodi red po red u GDScript, pa je pisana skalarno, bez alokacija u koraku i s
 * točno određenim redoslijedom računa. Predznaci: + je udesno (rubnik, nagib, skretanje, kut proklizavanja),
 * dok je `heading` yaw kao u Three.js (+ ulijevo).
 *
 * Okvir skije na padini: n normala, f smjer skija u tangentnoj ravnini, r = f x n (udesno).
 * Brzina na snijegu uvijek leži u ravnini: v = vf·f + vs·r.
 */

/** Stalni korak integracije. */
export const SKI_STEP = 1 / 120;
const H = SKI_STEP;
/** Prepreke i mreže u blizini osvježavaju se rjeđe; za 12 koraka skijaš prijeđe najviše 4,2 m. */
const NEAR_STEPS = 12;
const NEAR_RADIUS = 6;
const MAX_FRAME = 0.25;

function zero(): Vec3 { return { x: 0, y: 0, z: 0 }; }
function pose(): SkiPose { return { pos: zero(), heading: 0, edge: 0, load: 0.5 }; }

/** Udio kojim se veličina u jednom koraku približi cilju uz vremensku konstantu tau. */
function blend(tau: number): number { return 1 - Math.exp(-H / tau); }

export class SkierSim implements ISkierSim {
  readonly state: SkierState;

  private readonly c: Constants;
  private readonly limit: number;

  // Prigušenja, izračunata jednom.
  private readonly kSteer: number;
  private readonly kEdge: number;
  private readonly kWedge: number;
  private readonly kBrake: number;
  private readonly kTuck: number;
  private readonly kCrouch: number;
  private readonly kGrip: number;
  private readonly kLoad: number;
  private readonly kLean: number;

  // Ulaz zadnjeg poziva `update`.
  private inSteer = 0;
  private inEdge = 0;
  private inWedge = 0;
  private inBrake = 0;
  private inTuck = 0;
  private inPole = 0;
  private inJump = false;
  private inFore = 0;

  // Stanje gibanja.
  private mode: SkierMode = 'ski';
  private px = 0; private py = 0; private pz = 0;
  private vx = 0; private vy = 0; private vz = 0;
  private psi = 0;
  private nx = 0; private ny = 1; private nz = 0;

  // Zaglađene namjere i stanje skija.
  private steer = 0;
  private edgeWish = 0;
  private wedge = 0;
  private brake = 0;
  private tuck = 0;
  private crouch = 0;
  private fore = 0;
  /** Rubljenje od skretanja i od traverze; ukupni kut je zbroj. */
  private edgeSteer = 0;
  private edgeAngle = 0;
  private lean = 0;
  private carve = 0;
  private slip = 0;
  private slipSpeed = 0;
  /** Okomito opterećenje (g) koje osjeća težište i ukupna sila podloge za prikaz. */
  private load = 1;
  private force = 1;
  private turnSide = 1;
  private brakeSide = 0;
  /** Nakon zavoja do zaustavljanja skijaš stoji dok igrač ne pusti skretanje. */
  private stopLatch = false;
  /** Prestupanje je dopušteno samo kad se kreće s mjesta; inače bi držani zavoj na kraju vrtio skijaša u krug. */
  private stepping = false;
  private polePhase = 0;
  private poleStrength = 0;
  private jumpHeld = false;
  private sinceGround = 0;
  private sinceJump = 1;
  private airTime = 0;
  private spin = 0;
  private landing = 0;
  private fallReason: FallReason | null = null;
  private fallTime = 0;
  private standPending = false;
  private distance = 0;

  // Podloga u trenutačnoj točki.
  private readonly surf: SurfaceSample = { groomed: 1, powder: 0, ice: 0, rock: 0, sdf: 32, lateral: 0 };
  private mu = 0; private muV = 0; private gripCap = 0;

  // Okvir skije i pomoćne varijable koraka.
  private fx = 0; private fy = 0; private fz = -1;
  private rx = 1; private ry = 0; private rz = 0;

  private readonly n: Vec3 = { x: 0, y: 1, z: 0 };
  private readonly near: Obstacle[] = [];
  private nearCount = 0;
  private nearTimer = 0;
  /** Mreže kao ravni odsječci x0, z0, x1, z1 i popis bliskih. */
  private readonly nets: Float64Array;
  private readonly nearNets: Int32Array;
  private nearNetCount = 0;
  private acc = 0;

  constructor(private readonly m: IMountain, cfg: PhysicsConfig) {
    const c = readConstants(cfg);
    this.c = c;
    this.kSteer = blend(c.steerTime);
    this.kEdge = blend(c.edgeTime);
    this.kWedge = blend(c.wedgeTime);
    this.kBrake = blend(c.brakeTime);
    this.kTuck = blend(c.tuckTime);
    this.kCrouch = blend(c.crouchTime);
    this.kGrip = blend(c.gripTime);
    this.kLoad = blend(c.loadTime);
    this.kLean = blend(c.leanTime);
    this.limit = m.data.size / 2 - 12;

    let count = 0;
    for (const net of m.data.nets) count += Math.max(0, net.points.length - 1);
    this.nets = new Float64Array(count * 4);
    this.nearNets = new Int32Array(count);
    let o = 0;
    for (const net of m.data.nets) {
      for (let i = 1; i < net.points.length; i++) {
        const a = net.points[i - 1]; const b = net.points[i];
        if (!a || !b) continue;
        this.nets[o++] = a[0]; this.nets[o++] = a[2]; this.nets[o++] = b[0]; this.nets[o++] = b[2];
      }
    }

    this.state = {
      mode: 'ski', pos: zero(), vel: zero(), speed: 0, heading: 0, lean: 0, pitch: 0, roll: 0, normal: { x: 0, y: 1, z: 0 },
      tuck: 0, wedge: 0, crouch: 0, slip: 0, skid: 0, carve: 0, load: 1,
      surface: { groomed: 1, powder: 0, ice: 0, rock: 0, sdf: 32, lateral: 0 },
      airTime: 0, landing: 0, fallReason: null, fallTime: 0, polePhase: 0, left: pose(), right: pose(), distance: 0,
    };
  }

  // ---------------------------------------------------------------- javno sučelje

  reset(x: number, z: number, heading: number, speed = 0): void {
    this.px = clamp(x, -this.limit, this.limit);
    this.pz = clamp(z, -this.limit, this.limit);
    this.psi = wrapAngle(heading);
    this.clearMotion();
    this.distance = 0;
    this.placeOnSnow();
    this.setForwardSpeed(speed);
    this.publish(0);
  }

  update(dt: number, input: SkiInput): void {
    this.inSteer = cleanInput(input.steer, -1, 1);
    this.inEdge = cleanInput(input.edge, 0, 1);
    this.inWedge = cleanInput(input.wedge, 0, 1);
    this.inBrake = cleanInput(input.brake, 0, 1);
    this.inTuck = cleanInput(input.tuck, 0, 1);
    this.inPole = cleanInput(input.pole, 0, 1);
    this.inFore = cleanInput(input.foreAft, -1, 1);
    this.inJump = input.jump;
    this.landing = 0;
    if (this.mode === 'lift') { this.publish(0); return; }
    this.acc += clamp(Number.isFinite(dt) ? dt : 0, 0, MAX_FRAME);
    // Mala tolerancija: 0,1 s mora dati 12 koraka i kad se zbraja u komadima koji nisu točni u binarnom zapisu.
    while (this.acc >= H - 1e-9) {
      this.acc -= H;
      this.step();
    }
    if (this.acc < 0) this.acc = 0;
    this.publish(this.acc);
  }

  recover(): void {
    if (this.mode === 'fallen') {
      if (this.fallTime >= this.c.standUpDelay) this.standUp();
      else this.standPending = true;
    } else if (this.mode === 'ski' && this.speed() < 1.5) {
      this.standUp();
    }
  }

  attach(pos: Vec3, heading: number): void {
    if (this.mode !== 'lift') { this.clearMotion(); this.mode = 'lift'; }
    this.px = pos.x; this.py = pos.y; this.pz = pos.z;
    this.psi = wrapAngle(heading);
    this.nx = 0; this.ny = 1; this.nz = 0;
    this.publish(0);
  }

  release(speed: number): void {
    this.clearMotion();
    this.placeOnSnow();
    this.setForwardSpeed(speed);
    this.publish(0);
  }

  // ---------------------------------------------------------------- korak

  private step(): void {
    const ox = this.px; const oy = this.py; const oz = this.pz;
    this.controls();
    if (this.mode === 'air') this.stepAir();
    else if (this.mode === 'fallen') this.stepFallen();
    else this.stepGround();
    this.collide();
    this.sinceJump += H;
    if (Number.isFinite(this.px + this.py + this.pz + this.vx + this.vy + this.vz + this.psi)) {
      const dx = this.px - ox; const dy = this.py - oy; const dz = this.pz - oz;
      this.distance += Math.sqrt(dx * dx + dy * dy + dz * dz);
    } else {
      // Zadnja obrana: neispravan broj nikad ne smije ostati u stanju.
      this.px = ox; this.pz = oz;
      if (!Number.isFinite(this.psi)) this.psi = 0;
      this.clearMotion();
      this.placeOnSnow();
    }
  }

  /** Prigušuje namjere igrača; tijelo ne može trenutačno promijeniti stav. */
  private controls(): void {
    const c = this.c;
    this.steer += (this.inSteer - this.steer) * this.kSteer;
    this.edgeWish += (this.inEdge - this.edgeWish) * this.kEdge;
    this.wedge += (this.inWedge * (1 - this.inBrake) - this.wedge) * this.kWedge;
    this.brake += (this.inBrake - this.brake) * this.kBrake;
    this.tuck += (this.inTuck * (1 - this.inBrake) * (1 - this.inWedge) - this.tuck) * this.kTuck;
    this.fore += (this.inFore - this.fore) * this.kEdge;
    if (this.inSteer > 0.15) this.turnSide = 1;
    else if (this.inSteer < -0.15) this.turnSide = -1;

    // Skok: čučanj dok se drži, odraz pri otpuštanju. Kratko nakon ruba skakaonice odraz još vrijedi.
    const grounded = this.mode === 'ski' || (this.mode === 'air' && this.sinceGround < c.coyoteTime);
    if (this.jumpHeld && !this.inJump && grounded && this.sinceJump > 0.3) this.jump();
    this.jumpHeld = this.inJump;
    const compress = clamp(0.35 * (this.load - 1.15), 0, 0.7);
    const want = this.mode === 'fallen' ? 0 : this.inJump ? 1 : compress;
    this.crouch += (want - this.crouch) * this.kCrouch;

    // Zamah štapovima: jedan ciklus traje polePeriod, a držana tipka započinje novi tek kad stari završi.
    if (this.polePhase > 0) {
      this.polePhase += H / c.polePeriod;
      if (this.polePhase >= 1) this.polePhase = 0;
    }
    if (this.polePhase === 0 && this.inPole > 0.05 && this.mode === 'ski' && this.speed() < c.poleMaxSpeed
      && this.inWedge < 0.3 && this.inBrake < 0.3) {
      this.polePhase = H / c.polePeriod;
      this.poleStrength = this.inPole;
    }
  }

  private jump(): void {
    const v = lerp(this.c.jumpSpeedMin, this.c.jumpSpeedMax, this.crouch);
    // Odraz je na pola puta između okomice na snijeg i svjetske okomice.
    this.vx += 0.5 * this.nx * v;
    this.vy += 0.5 * (this.ny + 1) * v;
    this.vz += 0.5 * this.nz * v;
    this.sinceJump = 0;
    if (this.mode === 'ski') this.takeOff();
  }

  private takeOff(): void {
    this.mode = 'air';
    this.airTime = 0;
    this.sinceGround = 0;
    this.load = 0;
    this.force = 0;
  }

  /** Trenje, brzinski dio trenja i najveći bočni hvat za mješavinu podloga. */
  private readSurface(): void {
    const c = this.c; const s = this.surf;
    this.m.surface(this.px, this.pz, s);
    this.mu = lerp(lerp(lerp(c.muGroomed, c.muPowder, s.powder), c.muIce, s.ice), c.muRock, s.rock);
    this.muV = lerp(lerp(c.muSpeedGroomed, c.muSpeedPowder, s.powder), c.muSpeedIce, s.ice);
    this.gripCap = lerp(lerp(lerp(c.gripGroomed, c.gripPowder, s.powder), c.gripIce, s.ice), c.gripRock, s.rock);
  }

  /** f = smjer skije spušten okomito na tangentnu ravninu (tako yaw od f ostaje točno ψ), r = f x n. */
  private frame(): void {
    const hx = -Math.sin(this.psi); const hz = -Math.cos(this.psi);
    const hy = -(hx * this.nx + hz * this.nz) / this.ny;
    const l = 1 / Math.sqrt(1 + hy * hy);
    const x = hx * l; const y = hy * l; const z = hz * l;
    this.fx = x; this.fy = y; this.fz = z;
    this.rx = y * this.nz - z * this.ny;
    this.ry = z * this.nx - x * this.nz;
    this.rz = x * this.ny - y * this.nx;
  }

  private stepGround(): void {
    const c = this.c;
    this.readSurface();
    this.frame();
    const powder = this.surf.powder;
    const vf0 = this.vx * this.fx + this.vy * this.fy + this.vz * this.fz;
    const vs0 = this.vx * this.rx + this.vy * this.ry + this.vz * this.rz;
    const v0 = Math.sqrt(vf0 * vf0 + vs0 * vs0);
    // Sastavnice teže duž skije i bočno.
    const gf = -c.gravity * this.fy;
    const gs = -c.gravity * this.ry;
    const normal = c.gravity * clamp(this.load, 0.1, 2.4);

    this.updateEdge(v0, powder);
    if (this.hold(v0, gf, gs, normal)) return;

    const theta = this.edgeAngle;
    const grip = this.gripAccel(vs0, theta, normal);

    // --- bočno: rub pretvara bočnu brzinu u smjer skije, najviše do granice hvata (kulonski)
    const vs1 = vs0 + gs * H;
    const wish = vs1 * this.kGrip;
    const dMax = grip * H;
    const dv = clamp(wish, -dMax, dMax);
    const vs2 = vs1 - dv;
    // Rezani zavoj: sila je okomita na brzinu pa ne troši energiju. Proklizavanje: sila je okomita na skiju i koči.
    const hooked = this.brake > 0.05 ? 0 : 1 - this.carve + this.carve * (Math.abs(wish) > dMax ? dMax / Math.abs(wish) : 1);
    const kept = lerp(c.skidEfficiency * Math.max(0, 1 - v0 / c.skidEfficiencySpeed), c.carveEfficiency, this.carve) * hooked * Math.max(0, vs1 * vs1 - vs2 * vs2);
    let vf1 = vf0 + gf * H;
    vf1 = vf1 >= 0 ? Math.sqrt(vf1 * vf1 + kept) : -Math.sqrt(vf1 * vf1 + kept);

    // --- odguravanje štapovima ili klizačkim korakom
    vf1 += this.poleAccel(vf1) * H;

    // --- uzdužni otpori: trenje mu·F i otpor zraka ½ρC_dA v²/m
    const lat = dv / H;
    const press = Math.sqrt(normal * normal + lat * lat);
    let mu = this.mu + this.muV * v0 + c.muCarve * this.carve * Math.abs(theta);
    mu += this.wedge * (c.muWedge + c.muWedgeSpeed * v0);
    if (vf1 < -0.05) mu += c.muBackward;
    const v1 = Math.sqrt(vf1 * vf1 + vs2 * vs2);
    const slow = mu * press + this.airDrag(v1) * v1;
    const keep = v1 > 1e-6 ? Math.max(0, 1 - slow * H / v1) : 0;
    const vf2 = vf1 * keep;
    const vs3 = vs2 * keep;

    // --- zakretanje skija
    const pathRate = v0 > 0.5 ? (vf0 * (vs3 - vs0) - vs0 * (vf2 - vf0)) / (v0 * v0 * H) : 0;
    const rate = this.turnRate(v0, vf0, vs0, pathRate, grip, gs);
    this.spin = rate;

    let vx = vf2 * this.fx + vs3 * this.rx;
    let vy = vf2 * this.fy + vs3 * this.ry;
    let vz = vf2 * this.fz + vs3 * this.rz;
    const v2 = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (v2 > c.maxSpeed) { const k = c.maxSpeed / v2; vx *= k; vy *= k; vz *= k; }
    this.vx = vx; this.vy = vy; this.vz = vz;
    this.rotate(rate);

    this.slipSpeed = Math.abs(vs3);
    this.slip = v2 > 0.5 ? Math.atan2(-vs3, Math.abs(vf2)) : 0;
    // Tijelo se naginje prema rezultanti centripetalnog ubrzanja i teže: tan φ = v·ω/g.
    const leanWish = clamp(Math.atan(v0 * pathRate / c.gravity), -c.leanMax, c.leanMax);
    this.lean += (leanWish - this.lean) * this.kLean;
    this.advance(Math.min(v2, c.maxSpeed), lat);
  }

  /** Kut rubljenja: ciljni iz skretanja, ograničen ravnotežom, plus traverzni dio koji drži uzbrdne rubove. */
  private updateEdge(v: number, powder: number): void {
    const c = this.c;
    const turning = Math.abs(this.steer);
    // Bez dovoljno centrifugalne sile tijelo bi palo u zavoj: θ <= φ + angulacija.
    const balance = Math.atan(v * v / (c.sidecutRadius * c.gravity)) + c.angulation;
    const top = Math.min(lerp(c.edgeSkid, c.edgeCarve, this.edgeWish), balance);
    let want = this.steer * top * (1 - 0.6 * this.wedge) * (1 - 0.25 * this.tuck);
    want = lerp(want, this.brakeSide * c.edgeBrake, this.brake * smooth(v, 0.5, 2));
    const traverse = c.edgeTraverse * Math.asin(clamp(this.ry, -1, 1));
    // Spor skijaš ne smije skretanjem pustiti uzbrdne rubove, jer bi otklizao bočno niz padinu.
    if (want * traverse < 0) want *= smooth(v, 1.5, 5);
    // Prijelaz s ruba na rub traje 0,25 do 0,6 s i ide kroz ravnu skiju; brže pri većoj brzini, sporije u pršiću.
    const rate = lerp(c.edgeRateSlow, c.edgeRateFast, clamp(v / c.edgeRateSpeed, 0, 1)) * (1 - c.powderEdgeSlow * powder);
    this.edgeSteer += clamp((want - this.edgeSteer) * c.edgeResponse, -rate, rate) * H;
    this.edgeAngle = clamp(this.edgeSteer + traverse, -c.edgeMax, c.edgeMax);

    const engaged = smooth(Math.abs(this.edgeSteer), c.edgeEngageLow, c.edgeEngageHigh);
    this.carve = this.edgeWish * engaged * smooth(v, c.carveSpeedLow, c.carveSpeedHigh) * (1 - 0.45 * powder)
      * (1 - 0.8 * this.surf.ice) * (1 - this.wedge) * (1 - this.brake) * smooth(turning, 0.03, 0.2);
  }

  /** Stojeći skijaš: miruje dok je sila niz skije manja od statičkog trenja, a bočnu drže rubovi. */
  private hold(v: number, gf: number, gs: number, normal: number): boolean {
    const c = this.c;
    if (Math.abs(this.inSteer) < 0.15) this.stopLatch = false;
    if (v > c.stepTurnSpeed) this.stepping = false;
    // Tko pusti pa ponovno pritisne skretanje dok sporo klizi, smije prestupati; inače ne bi imao nadzor nad smjerom.
    else if (Math.abs(this.inSteer) < 0.15) this.stepping = true;
    if (v > c.holdSpeed || this.polePhase > 0) return false;
    const along = (c.muStatic + this.wedge * c.muWedge + this.brake) * normal;
    const side = Math.min(this.gripCap, Math.tan(c.gripBias + Math.abs(this.edgeAngle))) * normal;
    // Skije okrenute uzbrdo drži položaj „riblje kosti“, pa skijaš ne klizi unatrag.
    if (gf > along || Math.abs(gs) > side) return false;
    if (v > 0 && Math.abs(this.inSteer) > 0.2 && this.brake < 0.3) this.stopLatch = true;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.carve = 0;
    this.slip = 0;
    this.slipSpeed = 0;
    this.lean += (0 - this.lean) * this.kLean;
    this.load += (this.ny - this.load) * this.kLoad;
    this.force = this.load;
    this.stepping = !this.stopLatch;
    this.spin = this.stopLatch ? 0 : this.steer * c.stepTurnRate * (1 - this.brake);
    this.rotate(this.spin);
    this.py = this.m.height(this.px, this.pz);
    return true;
  }

  /**
   * Najveće bočno ubrzanje ruba. Rub drži dok rezultanta sile ostaje unutar platforme koju je urezao: a/N <= tan θ
   * (uz pričuvu od angulacije), a ukupno najviše koliko izdrži snijeg.
   */
  private gripAccel(vs: number, theta: number, normal: number): number {
    const c = this.c;
    const toward = vs > 0 ? -theta : theta;
    // Pričuva nastaje tek kad je rub postavljen; ravna skija jedva drži pa je mali otklon palice blag zavoj.
    const angle = clamp(c.gripBias * smooth(Math.abs(theta), 0, 0.2) + toward, 0, 1.4);
    let k = clamp(Math.tan(angle), c.gripMin, this.gripCap);
    k = Math.max(k, Math.min(this.gripCap, c.gripWedge * this.wedge));
    // Pokrenut (proklizan) snijeg pruža manji otpor od ureza.
    k *= lerp(1, c.gripKinetic, clamp(Math.abs(vs) / c.gripKineticSlip, 0, 1) * (1 - this.carve));
    return k * normal;
  }

  /** Brzina zakretanja skija (rad/s, + udesno). */
  private turnRate(v: number, vf: number, vs: number, pathRate: number, grip: number, gs: number): number {
    const c = this.c;
    const trust = smooth(v, 0.3, 1.8);
    // β > 0: skija gleda desno od smjera gibanja.
    const beta = v > 0.3 ? Math.atan2(-vs, vf) : 0;

    // Rezani zavoj: R = R_sc·cos θ, a ω = v/R; platforma ne može dati više od granice hvata pa skija tada malo ispire.
    const side = this.edgeSteer >= 0 ? 1 : -1;
    const radius = Math.max(c.minCarveRadius, c.sidecutRadius * Math.cos(this.edgeAngle)
      * (1 + c.powderRadiusScale * this.surf.powder) * (1 - 0.1 * this.fore));
    const room = Math.max(0.5, grip * (c.carveOverdrive + c.iceOverdrive * this.surf.ice) + side * gs);
    const carveRate = side * Math.min(v / radius, room / Math.max(v, 1));
    const excess = beta - clamp(beta, -c.carveSlipLimit, c.carveSlipLimit);

    // Proklizani zavoj: skije se zakreću ispred smjera gibanja za kut β*, a trenje polako okreće putanju za njima.
    const slipWish = this.steer * lerp(c.slipAngleSlow, c.slipAngleFast, clamp(v / c.slipAngleSpeed, 0, 1));
    const skidRate = pathRate + (slipWish - beta) / c.slipTime;

    let rate = lerp(skidRate, carveRate - excess / c.slipTime, this.carve);
    let cap = Math.abs(beta) > 0.6 ? c.turnRateAlign : Math.min(c.turnRateSkid, 0.25 + v / c.minSkidRadius);

    // Uz padinu spori zavoj zamire: držano skretanje završava zaustavljanjem, a ne novim krugom.
    if (this.fy > 0.03 && Math.abs(beta) < 0.6) cap *= smooth(v, 2.5, 9);

    if (this.wedge > 0.01) {
      const wedgeRate = this.steer * Math.min(v / c.wedgeRadius, c.wedgeTurnAccel / Math.max(v, 1));
      const slack = beta - clamp(beta, -0.12, 0.12);
      rate = lerp(rate, wedgeRate - slack / c.slipTime, Math.min(1, this.wedge * 2));
    }

    if (this.brake > 0.05) {
      if (this.brakeSide === 0) this.brakeSide = this.chooseBrakeSide(beta);
      // Dozirano kočenje u zavoju prati skretanje; puno zaustavljanje zadržava stranu na kojoj je počelo.
      else if (this.inBrake < 0.65 && Math.abs(this.inSteer) > 0.3) this.brakeSide = this.inSteer > 0 ? 1 : -1;
      const brakeRate = pathRate + (this.brakeSide * c.slipAngleBrake * this.brake - beta) / c.slipTime;
      rate = lerp(rate, brakeRate, Math.min(1, this.brake * 2));
      cap = lerp(cap, c.turnRateBrake, this.brake);
    } else {
      this.brakeSide = 0;
    }
    rate = clamp(rate, -cap, cap) * trust;
    // Pri hodu se skije prestupaju u smjeru skretanja.
    if (this.stepping) rate += this.steer * c.stepTurnRate * (1 - smooth(v, 0.4, c.stepTurnSpeed)) * (1 - this.brake);
    return rate;
  }

  private chooseBrakeSide(beta: number): number {
    if (Math.abs(this.inSteer) > 0.15) return this.inSteer > 0 ? 1 : -1;
    if (Math.abs(beta) > 0.1) return beta > 0 ? 1 : -1;
    // Bez skretanja se zaustavlja prema strani na koju su skije već okrenute, inače kao u zadnjem zavoju.
    if (Math.abs(this.ry) > 0.05) return this.ry > 0 ? 1 : -1;
    return this.turnSide;
  }

  private poleAccel(vf: number): number {
    const c = this.c;
    if (this.polePhase <= 0) return 0;
    const t = (this.polePhase - 0.12) / 0.48;
    if (t <= 0 || t >= 1) return 0;
    const s = Math.sin(Math.PI * t);
    return this.poleStrength * c.poleAccel * s * s * clamp(1 - vf / c.poleMaxSpeed, 0, 1);
  }

  /** ½ρC_dA/m; množi se s v². Zavoj otvara stav, pa je čučanj u zavoju manje djelotvoran. */
  private airDrag(v: number): number {
    const c = this.c;
    const t = this.tuck * (1 - c.tuckTurnLoss * smooth(Math.abs(this.edgeSteer), 0.15, 0.6));
    const cda = Math.min(lerp(c.cdaUpright, c.cdaTuck, t), lerp(c.cdaUpright, c.cdaCrouch, this.crouch));
    return 0.5 * c.airDensity * cda / c.mass * v;
  }

  /** Zakret oko normale; račun u tangentnoj ravnini čuva točan polumjer i na strmini. */
  private rotate(rate: number): void {
    const a = rate * H;
    const x = this.fx + a * this.rx;
    const z = this.fz + a * this.rz;
    this.psi = Math.atan2(-x, -z);
  }

  /** Pomak po snijegu, opterećenje iz zakrivljenosti i odluka o odvajanju od podloge. */
  private advance(v: number, lat: number): void {
    const c = this.c;
    const nx0 = this.nx; const ny0 = this.ny; const nz0 = this.nz;
    const ox = this.px; const oy = this.py; const oz = this.pz;
    const x = clamp(ox + this.vx * H, -this.limit, this.limit);
    const z = clamp(oz + this.vz * H, -this.limit, this.limit);
    const free = oy + this.vy * H;
    const h = this.m.height(x, z);
    if (h - free > c.wallRise) { this.hitWall(v); return; }
    this.px = x; this.pz = z;
    if (free - h > c.takeoffGap) {
      // Rub skakaonice: podloga je naglo nestala.
      this.py = free;
      this.takeOff();
      return;
    }
    this.m.normal(x, z, this.n);
    if (this.n.x * nx0 + this.n.y * ny0 + this.n.z * nz0 > 0.75) {
      this.nx = this.n.x; this.ny = this.n.y; this.nz = this.n.z;
    }
    // Inače uzorak normale prelazi preko ruba skakaonice; do odvajanja vrijedi stara.

    // N/m = g·n_y - v·dn/dt: udolina pritišće, prijelom padine rasterećuje. Noge upijaju dio kratkih neravnina.
    const bend = -(this.vx * (this.nx - nx0) + this.vy * (this.ny - ny0) + this.vz * (this.nz - nz0)) / H;
    const raw = clamp(ny0 + bend / c.gravity * (1 - c.loadAbsorb), -2, 4);
    this.load += (raw - this.load) * this.kLoad;
    const g = Math.max(0, this.load);
    this.force = Math.sqrt(g * g + (lat / c.gravity) * (lat / c.gravity));
    if (this.load < c.takeoffLoad && v > 3) {
      this.py = Math.max(h, free);
      this.takeOff();
      return;
    }
    this.py = h;
    this.sinceGround = 0;
    this.keepTangent(v);
  }

  /** Vraća brzinu u novu tangentnu ravninu; glatka zakrivljenost mijenja smjer, a ne iznos brzine. */
  private keepTangent(v: number): void {
    const d = this.vx * this.nx + this.vy * this.ny + this.vz * this.nz;
    const x = this.vx - d * this.nx; const y = this.vy - d * this.ny; const z = this.vz - d * this.nz;
    const l = Math.sqrt(x * x + y * y + z * z);
    const k = l > 1e-9 ? v / l : 0;
    this.vx = x * k; this.vy = y * k; this.vz = z * k;
  }

  /** Okomita prepreka u visinskom polju (bok skakaonice). */
  private hitWall(v: number): void {
    const c = this.c;
    if (v > c.bumpSpeed) { this.fall('prop'); this.vx *= -0.1; this.vz *= -0.1; this.vy = 0; return; }
    this.vx = 0; this.vy = 0; this.vz = 0;
    // Skije se okrenu niz padinu da skijaš ne ostane zarobljen licem uza zid.
    const down = Math.atan2(-this.nx, -this.nz);
    this.psi += clamp(wrapAngle(down - this.psi), -1.5 * H, 1.5 * H);
  }

  private stepAir(): void {
    const c = this.c;
    this.airTime += H;
    this.sinceGround += H;
    const speed = this.speed();
    // Slobodan let: teža i otpor zraka, uz malu kontrolu smjera.
    const drag = this.airDrag(speed) * speed;
    const keep = speed > 1e-6 ? Math.max(0, 1 - drag * H / speed) : 1;
    const hx = -Math.sin(this.psi); const hz = -Math.cos(this.psi);
    this.vx = this.vx * keep - hz * this.steer * c.airSteerAccel * H;
    this.vz = this.vz * keep + hx * this.steer * c.airSteerAccel * H;
    this.vy = this.vy * keep - c.gravity * H;
    this.spin += (this.steer * c.airTurnRate - this.spin) * this.kLean * 0.5;
    this.psi = wrapAngle(this.psi - this.spin * H);
    this.edgeSteer += (0 - this.edgeSteer) * this.kLean;
    this.edgeAngle = this.edgeSteer;
    this.lean += (this.steer * 0.15 - this.lean) * this.kLean;
    this.carve = 0; this.slip = 0; this.slipSpeed = 0;
    this.px = clamp(this.px + this.vx * H, -this.limit, this.limit);
    this.pz = clamp(this.pz + this.vz * H, -this.limit, this.limit);
    this.py += this.vy * H;
    this.m.surface(this.px, this.pz, this.surf);
    const h = this.m.height(this.px, this.pz);
    if (this.py <= h) this.land(h);
  }

  private land(h: number): void {
    const c = this.c;
    this.py = h;
    this.m.normal(this.px, this.pz, this.n);
    if (this.n.y < 0.4) { this.n.x = 0; this.n.y = 1; this.n.z = 0; }
    this.nx = this.n.x; this.ny = this.n.y; this.nz = this.n.z;
    const vn = -(this.vx * this.nx + this.vy * this.ny + this.vz * this.nz);
    const impact = Math.max(0, vn);
    this.vx += vn * this.nx; this.vy += vn * this.ny; this.vz += vn * this.nz;
    this.landing = Math.max(this.landing, impact);
    if (impact > c.landingFall) { this.fall('landing'); return; }
    const keep = 1 - clamp((impact - c.landingSoft) * c.landingLoss, 0, 0.4);
    this.vx *= keep; this.vy *= keep; this.vz *= keep;
    this.mode = 'ski';
    this.load = Math.min(3, 1 + 0.35 * impact);
    this.force = this.load;
    this.frame();
    const vs = this.vx * this.rx + this.vy * this.ry + this.vz * this.rz;
    // Rub se hvata samo pri doskoku gotovo poprijeko na tvrdom i pri velikoj brzini.
    if (Math.abs(vs) > c.edgeCatchSpeed && this.surf.powder < 0.3 && this.brake < 0.3) this.fall('edge');
  }

  private stepFallen(): void {
    const c = this.c;
    this.fallTime += H;
    this.airTime = 0;
    this.vy -= c.gravity * H;
    this.px = clamp(this.px + this.vx * H, -this.limit, this.limit);
    this.pz = clamp(this.pz + this.vz * H, -this.limit, this.limit);
    this.py += this.vy * H;
    this.spin += (0 - this.spin) * this.kLoad * 0.15;
    this.psi = wrapAngle(this.psi - this.spin * H);
    this.lean += (0 - this.lean) * this.kLean;
    this.edgeSteer = 0; this.edgeAngle = 0; this.carve = 0; this.slip = 0; this.slipSpeed = 0;
    const h = this.m.height(this.px, this.pz);
    if (this.py <= h) {
      this.py = h;
      this.m.surface(this.px, this.pz, this.surf);
      this.m.normal(this.px, this.pz, this.n);
      this.nx = this.n.x; this.ny = this.n.y; this.nz = this.n.z;
      const vn = this.vx * this.nx + this.vy * this.ny + this.vz * this.nz;
      if (vn < 0) { this.vx -= vn * this.nx; this.vy -= vn * this.ny; this.vz -= vn * this.nz; }
      // Trenje tijela raste jer se skijaš ukopava, pa se zaustavi i na strmini.
      const v = this.speed();
      const mu = c.fallFriction + c.fallFrictionGrowth * this.fallTime + 0.25 * this.surf.powder;
      const keep = v > 1e-6 ? Math.max(0, 1 - mu * c.gravity * this.ny * H / v) : 0;
      this.vx *= keep; this.vy *= keep; this.vz *= keep;
      this.load = 1; this.force = 1;
    }
    if (this.standPending && this.fallTime >= c.standUpDelay) this.standUp();
  }

  private fall(reason: FallReason): void {
    this.mode = 'fallen';
    this.fallReason = reason;
    this.fallTime = 0;
    this.standPending = false;
    this.polePhase = 0;
    this.airTime = 0;
    this.spin = clamp(this.spin + this.turnSide * 0.03 * this.speed(), -2, 2);
    this.vx *= 0.85; this.vy *= 0.85; this.vz *= 0.85;
  }

  /** Ustajanje poprijeko na padinu na najbližem slobodnom mjestu. */
  private standUp(): void {
    const ox = this.px; const oz = this.pz;
    let found = this.clearSpot(ox, oz);
    for (let ring = 1; ring <= 10 && !found; ring++) {
      for (let k = 0; k < 12 && !found; k++) {
        const a = k * Math.PI / 6;
        const x = ox + Math.sin(a) * ring * 1.2;
        const z = oz + Math.cos(a) * ring * 1.2;
        if (this.clearSpot(x, z)) { this.px = x; this.pz = z; found = true; }
      }
    }
    const heading = this.psi;
    this.clearMotion();
    this.placeOnSnow();
    if (this.nx * this.nx + this.nz * this.nz > 1e-4) {
      // Od dva smjera poprijeko na padinu bira se onaj bliži dosadašnjem.
      const down = Math.atan2(-this.nx, -this.nz);
      this.psi = wrapAngle(down + (wrapAngle(heading - down) >= 0 ? 1 : -1) * Math.PI / 2);
    }
    this.publish(0);
  }

  private clearSpot(x: number, z: number): boolean {
    if (Math.abs(x) > this.limit || Math.abs(z) > this.limit) return false;
    this.m.normal(x, z, this.n);
    if (this.n.y < 0.72) return false;
    if (this.m.obstacles(x, z, 0.9, this.near) > 0) { this.nearTimer = 0; return false; }
    this.nearTimer = 0;
    for (let i = 0; i < this.nets.length; i += 4) if (this.netDistance(i, x, z) < 0.9) return false;
    return true;
  }

  // ---------------------------------------------------------------- sudari

  private collide(): void {
    if (this.nearTimer <= 0) {
      this.nearTimer = NEAR_STEPS;
      this.nearCount = this.m.obstacles(this.px, this.pz, NEAR_RADIUS, this.near);
      this.nearNetCount = 0;
      for (let i = 0; i < this.nets.length; i += 4) {
        if (this.netDistance(i, this.px, this.pz) < NEAR_RADIUS) this.nearNets[this.nearNetCount++] = i;
      }
    }
    this.nearTimer--;
    for (let i = 0; i < this.nearCount; i++) {
      const o = this.near[i];
      if (o) this.hitObstacle(o);
    }
    for (let i = 0; i < this.nearNetCount; i++) this.hitNet(this.nearNets[i] ?? 0);
  }

  private hitObstacle(o: Obstacle): void {
    const c = this.c;
    const dx = this.px - o.x; const dz = this.pz - o.z;
    const r = o.radius + c.bodyRadius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r || this.py > o.y + o.height) return;
    const d = Math.sqrt(d2);
    // Točno u sredini nema smjera; tada ga daje suprotnost gibanja.
    const ux = d > 1e-4 ? dx / d : 1; const uz = d > 1e-4 ? dz / d : 0;
    this.push(o.x + ux * r, o.z + uz * r);
    this.turnAside(ux, uz);
    const into = -(this.vx * ux + this.vz * uz);
    if (into <= 0) return;
    this.deflect(ux, uz, into, c.bumpRestitution, into > c.bumpSpeed ? 0.6 : into > 0.6 ? 0.9 : 1);
    if (into > c.bumpSpeed && this.mode !== 'fallen') this.fall(o.kind === 'tree' ? 'tree' : o.kind === 'rock' ? 'rock' : 'prop');
  }

  private netDistance(i: number, x: number, z: number): number {
    const ax = this.nets[i] ?? 0; const az = this.nets[i + 1] ?? 0;
    const ex = (this.nets[i + 2] ?? 0) - ax; const ez = (this.nets[i + 3] ?? 0) - az;
    const t = clamp(((x - ax) * ex + (z - az) * ez) / Math.max(1e-6, ex * ex + ez * ez), 0, 1);
    const dx = x - ax - t * ex; const dz = z - az - t * ez;
    return Math.sqrt(dx * dx + dz * dz);
  }

  /** Mreža meko zaustavlja: poništava brzinu prema njoj, a pri većoj brzini skijaš padne u nju. */
  private hitNet(i: number): void {
    const c = this.c;
    if (this.py - this.m.terrainHeight(this.px, this.pz) > c.netHeight) return;
    const ax = this.nets[i] ?? 0; const az = this.nets[i + 1] ?? 0;
    const ex = (this.nets[i + 2] ?? 0) - ax; const ez = (this.nets[i + 3] ?? 0) - az;
    const t = clamp(((this.px - ax) * ex + (this.pz - az) * ez) / Math.max(1e-6, ex * ex + ez * ez), 0, 1);
    const dx = this.px - ax - t * ex; const dz = this.pz - az - t * ez;
    const d2 = dx * dx + dz * dz;
    if (d2 >= c.netRadius * c.netRadius) return;
    const d = Math.sqrt(d2);
    const ux = d > 1e-4 ? dx / d : -ez; const uz = d > 1e-4 ? dz / d : ex;
    const l = 1 / Math.max(1e-6, Math.sqrt(ux * ux + uz * uz));
    this.push(ax + t * ex + ux * l * c.netRadius, az + t * ez + uz * l * c.netRadius);
    this.turnAside(ux, uz);
    const into = -(this.vx * ux + this.vz * uz) * l;
    if (into <= 0) return;
    this.deflect(ux * l, uz * l, into, 0, into > 0.6 ? 0.9 : 1);
    if (into > c.netFallSpeed && this.mode !== 'fallen') this.fall('net');
  }

  /** Skijaš naslonjen na prepreku polako zakreće skije uz nju, da ne ostane zarobljen licem prema stablu. */
  private turnAside(ux: number, uz: number): void {
    if (this.mode !== 'ski' || this.speed() > 1.5 || Math.abs(this.inSteer) > 0.3) return;
    const off = wrapAngle(this.psi - Math.atan2(ux, uz));
    if (Math.abs(off) < 1.3) this.psi = wrapAngle(this.psi + (off >= 0 ? 2.2 : -2.2) * H);
  }

  /** Istiskuje skijaša iz prepreke natrag na snijeg. */
  private push(x: number, z: number): void {
    this.px = clamp(x, -this.limit, this.limit);
    this.pz = clamp(z, -this.limit, this.limit);
    const h = this.m.height(this.px, this.pz);
    if (this.mode === 'ski' || this.py < h) this.py = h;
  }

  /** Poništava brzinu prema prepreci (uz odboj e); klizanje uz nju prigušuje samo pravi udarac, jer naslonjen skijaš dodiruje prepreku u svakom koraku. */
  private deflect(ux: number, uz: number, into: number, e: number, slide: number): void {
    const tx = this.vx + into * ux; const tz = this.vz + into * uz;
    this.vx = tx * slide + ux * into * e;
    this.vz = tz * slide + uz * into * e;
    this.vy *= slide;
    if (this.mode !== 'ski') return;
    this.m.normal(this.px, this.pz, this.n);
    this.nx = this.n.x; this.ny = this.n.y; this.nz = this.n.z;
    const d = this.vx * this.nx + this.vy * this.ny + this.vz * this.nz;
    this.vx -= d * this.nx; this.vy -= d * this.ny; this.vz -= d * this.nz;
  }

  // ---------------------------------------------------------------- pomoćno

  private speed(): number {
    return Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz);
  }

  private clearMotion(): void {
    this.mode = 'ski';
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.steer = 0; this.edgeWish = 0; this.wedge = 0; this.brake = 0; this.tuck = 0; this.crouch = 0; this.fore = 0;
    this.edgeSteer = 0; this.edgeAngle = 0; this.lean = 0; this.carve = 0; this.slip = 0; this.slipSpeed = 0;
    this.load = 1; this.force = 1; this.turnSide = 1; this.brakeSide = 0; this.stopLatch = false; this.stepping = false;
    this.polePhase = 0; this.poleStrength = 0; this.jumpHeld = false; this.sinceGround = 0; this.sinceJump = 1;
    this.airTime = 0; this.spin = 0; this.landing = 0; this.fallReason = null; this.fallTime = 0; this.standPending = false;
    this.nearTimer = 0;
    this.acc = 0;
  }

  private placeOnSnow(): void {
    this.py = this.m.height(this.px, this.pz);
    this.m.normal(this.px, this.pz, this.n);
    this.nx = this.n.x; this.ny = this.n.y; this.nz = this.n.z;
    this.m.surface(this.px, this.pz, this.surf);
  }

  private setForwardSpeed(speed: number): void {
    const v = clamp(Number.isFinite(speed) ? speed : 0, 0, this.c.maxSpeed);
    this.frame();
    this.vx = this.fx * v; this.vy = this.fy * v; this.vz = this.fz * v;
  }

  /**
   * Prepisuje stanje za prikaz. `ahead` je ostatak vremena manji od koraka: položaj se za toliko produži po brzini
   * da slika teče glatko i kad osvježavanje zaslona nije višekratnik od 120 Hz.
   */
  private publish(ahead: number): void {
    const s = this.state; const c = this.c; const u = this.surf;
    const onSnow = this.mode === 'ski';
    s.mode = this.mode;
    s.pos.x = this.px + this.vx * ahead;
    s.pos.z = this.pz + this.vz * ahead;
    s.pos.y = this.py + this.vy * ahead;
    if (ahead > 0) {
      const h = this.m.height(s.pos.x, s.pos.z);
      if (s.pos.y < h || (onSnow && s.pos.y - h < c.takeoffGap)) s.pos.y = h;
    }
    s.vel.x = this.vx; s.vel.y = this.vy; s.vel.z = this.vz;
    s.speed = this.speed();
    s.heading = wrapAngle(this.psi - this.spin * ahead);
    s.lean = this.lean;
    s.normal.x = this.nx; s.normal.y = this.ny; s.normal.z = this.nz;
    this.publishAttitude(s);
    s.tuck = this.tuck; s.wedge = this.wedge; s.crouch = this.crouch;
    s.slip = Math.abs(this.slip);
    s.skid = onSnow ? smooth(this.slipSpeed, 0.35, 3.2) : 0;
    s.carve = onSnow ? this.carve * smooth(Math.abs(this.edgeAngle), 0.1, 0.5) : 0;
    s.load = this.force;
    s.surface.groomed = u.groomed; s.surface.powder = u.powder; s.surface.ice = u.ice; s.surface.rock = u.rock;
    s.surface.sdf = u.sdf; s.surface.lateral = u.lateral;
    s.airTime = this.airTime;
    s.landing = this.landing;
    s.fallReason = this.fallReason;
    s.fallTime = this.fallTime;
    s.polePhase = this.polePhase;
    s.distance = this.distance;
    this.publishSki(s.left, -1, onSnow);
    this.publishSki(s.right, 1, onSnow);
  }

  /** Nagib skija: na snijegu iz terena, u zraku se vrhovi polako spuštaju prema smjeru leta. + je vrh gore, odnosno desni bok dolje. */
  private publishAttitude(s: SkierState): void {
    if (this.mode === 'air') {
      const flat = Math.sqrt(this.vx * this.vx + this.vz * this.vz);
      const wish = clamp(Math.atan2(this.vy, Math.max(flat, 2)), -0.6, 0.35);
      s.pitch += (wish - s.pitch) * 0.12;
      s.roll *= 0.92;
      return;
    }
    this.frame();
    s.pitch = Math.asin(clamp(this.fy, -1, 1));
    s.roll = -Math.asin(clamp(this.ry, -1, 1));
  }

  private publishSki(out: SkiPose, side: number, onSnow: boolean): void {
    const c = this.c; const s = this.state;
    const half = c.stanceWidth * 0.5 * (1 + 1.4 * this.wedge);
    // Unutarnja skija zavoja ide malo naprijed; bez toga stav izgleda ukočeno.
    const lead = 0.1 * side * Math.sin(this.edgeAngle);
    const hx = -Math.sin(s.heading); const hz = -Math.cos(s.heading);
    out.pos.x = s.pos.x - hz * side * half + hx * lead;
    out.pos.z = s.pos.z + hx * side * half + hz * lead;
    out.pos.y = onSnow ? this.m.height(out.pos.x, out.pos.z) - c.powderSink * s.surface.powder * smooth(this.load, 0.1, 1) * (1 - 0.6 * smooth(s.speed, 4, 16))
      : s.pos.y;
    // U plugu su vrhovi skupljeni: lijeva skija gleda udesno, desna ulijevo.
    out.heading = wrapAngle(s.heading + side * c.wedgeAngle * this.wedge);
    out.edge = this.edgeAngle - side * 0.45 * this.wedge;
    // Vanjska skija nosi većinu tereta; u pršiću su opterećene jednako.
    const shift = clamp(this.lean * 0.55 + this.steer * 0.22 * this.wedge, -0.3, 0.3) * (1 - 0.7 * s.surface.powder);
    out.load = clamp(0.5 - side * shift, 0, 1);
  }
}

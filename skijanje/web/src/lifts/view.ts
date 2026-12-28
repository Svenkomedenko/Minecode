import {
  BufferGeometry, Color, DynamicDrawUsage, Euler, InstancedMesh, type Material, Matrix4, Mesh, Quaternion, type Scene, Vector3,
} from 'three';
import type { IMountain, Quality, Vec3 } from '../shared/contracts';
import type { LiftData, LiftKind } from '../shared/mountain-types';
import { buildCabinLamp, buildCableGeometry, buildCordGeometry, buildSeatedRider, buildStandingRider } from './geometry';
import {
  angleDelta, type CarrierPose, doorSide, hash01, type LiftLine, newCarrierPose, newSample, type RideController, smooth, TOW_LAG, TOW_START, wrap,
} from './kinematics';
import { createCableMaterial, createGlassMaterial } from './materials';

/** Dio knjižnice modela iz `render` koji liftovi koriste; geometrija i materijal su zajednički i ovdje se ne oslobađaju. */
export interface LiftModels {
  get(name: string): { readonly lods: readonly BufferGeometry[] } | null;
  readonly material: Material;
}

interface Detail { near: number; riders: number; towers: number; far: number }

const DETAIL: Record<Quality, Detail> = {
  low: { near: 45, riders: 130, towers: 90, far: 1100 },
  medium: { near: 75, riders: 230, towers: 160, far: 1900 },
  high: { near: 115, riders: 330, towers: 240, far: 3200 },
};

const SUITS = [0xc8452f, 0x2f6fb5, 0xe0a92e, 0x3b8a57, 0x7a4a9c, 0xd9dde2, 0x4a5a70, 0xe07a9a, 0x37a0a8].map((c) => new Color(c));
const WHITE = new Color(0xffffff);
const BAR_OPEN_ANGLE = 1.9;
const DOOR_TRAVEL = 0.55;
/** Koliko prije dolaska sjedala skijaši iz reda krenu prema crti i koliko nakon iskrcaja nestanu iz vida. */
const NPC_APPROACH = 5.5;
const NPC_LEAVE = 7;
/** Motka sidra do prečke, mjesto na kućištu iz kojega izlazi konop i koliko ga viri dok sidro miruje. */
const STICK = 1.09;
const TBAR_BOX = 0.88;
const TBAR_HANG = 0.25;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const ONE = new Vector3(1, 1, 1);
const HEADS: Record<LiftKind, string> = { chair: 'towerHeadChair', gondola: 'towerHeadGondola', tbar: 'towerHeadTbar' };

/** Skup primjeraka jednog dijela; svaki se okvir puni iznova samo onime što se može vidjeti. */
class Pool {
  readonly mesh: InstancedMesh;
  private n = 0;

  constructor(scene: Scene, geometry: BufferGeometry, material: Material, private readonly capacity: number, tinted: boolean, shadow: boolean) {
    this.mesh = new InstancedMesh(geometry, material, Math.max(1, capacity));
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (tinted) this.mesh.setColorAt(0, WHITE);
    this.mesh.instanceColor?.setUsage(DynamicDrawUsage);
    // Primjerci su razasuti duž cijelog lifta, pa zajednička kugla ne bi ništa odbacila; odbacuje se po udaljenosti.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  push(m: Matrix4, color?: Color): void {
    if (this.n >= this.capacity) return;
    this.mesh.setMatrixAt(this.n, m);
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }

  end(): void {
    const { mesh } = this;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (this.n === 0) return;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, this.n * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(0, this.n * 3);
      mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}

interface TowerView { x: number; y: number; z: number; tube: Matrix4; head: Matrix4; base: Matrix4; kind: LiftKind }

/** Os zaštitne šipke u sustavu sjedala. */
const BAR_PIVOT = new Vector3(0, -2.95, 0.27);
/** Cijev stupa završava ispod grede, koja visi ispod užeta. */
const TUBE_CUT: Record<LiftKind, number> = { chair: 0.66, gondola: 0.66, tbar: 0.42 };

export class LiftView {
  private readonly moving: Pool[] = [];
  private readonly still: Pool[] = [];
  private readonly chair: Pool;
  private readonly bar: Pool;
  private readonly chairFar: Pool;
  private readonly cabin: Pool;
  private readonly glass: Pool;
  private readonly doorL: Pool;
  private readonly doorR: Pool;
  private readonly doorGlassL: Pool;
  private readonly doorGlassR: Pool;
  private readonly cabinFar: Pool;
  private readonly lamp: Pool;
  private readonly grip: Pool;
  private readonly anchor: Pool;
  private readonly cord: Pool;
  private readonly seated: Pool;
  private readonly standing: Pool;
  private readonly wheels: Pool;
  private readonly tubes: Pool;
  private readonly heads: Record<LiftKind, Pool>;
  private readonly headsFar: Record<LiftKind, Pool>;
  private readonly bases: Pool;
  private readonly cables: Mesh;
  private readonly glassMaterial = createGlassMaterial();
  private readonly cableMaterial = createCableMaterial();
  private readonly own: BufferGeometry[] = [];
  private readonly towers: TowerView[] = [];
  private readonly wheelAngle: number[];
  private readonly wheelCentre: Vector3[] = [];
  private readonly side: (1 | -1)[];
  private readonly detail: Detail;
  private readonly lastFocus = new Vector3(Infinity, 0, 0);

  private readonly pose: CarrierPose = newCarrierPose();
  private readonly rope = newSample();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly quat = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly vec = new Vector3();
  private readonly dir = new Vector3();
  private readonly body = new Matrix4();
  private readonly local = new Matrix4();
  private readonly part = new Matrix4();
  private readonly windowBand = new Matrix4().makeScale(1.76, 9, 1.94).setPosition(0, 1.8 * 9 - 2.32, 0);
  private night = false;

  constructor(private readonly scene: Scene, private readonly mountain: IMountain, private readonly lines: readonly LiftLine[], models: LiftModels, quality: Quality) {
    this.detail = DETAIL[quality];
    this.wheelAngle = lines.map(() => 0);
    this.side = lines.map(doorSide);
    const total = (kind: LiftKind): number => lines.reduce((n, l) => n + (l.data.kind === kind ? l.count : 0), 0);
    const towersOf = (kind: LiftKind): number => lines.reduce((n, l) => n + (l.data.kind === kind ? l.data.towers.length : 0), 0);
    const seats = lines.reduce((n, l) => n + l.count * l.places, 0);
    const towers = lines.reduce((n, l) => n + l.data.towers.length, 0);
    const chairs = total('chair');
    const cabins = total('gondola');
    const bars = total('tbar');
    const m = models.material;
    // Bez pojedinog modela lift i dalje vozi, samo se taj dio ne vidi.
    const empty = new BufferGeometry();
    this.own.push(empty);
    const model = (name: string): BufferGeometry => models.get(name)?.lods[0] ?? empty;
    const add = (into: Pool[], g: BufferGeometry, material: Material, capacity: number, tinted: boolean, shadow: boolean): Pool => {
      const p = new Pool(scene, g, material, capacity, tinted, shadow);
      into.push(p);
      return p;
    };
    const moving = (name: string, capacity: number, shadow: boolean): Pool => add(this.moving, model(name), m, capacity, false, shadow);
    this.chair = moving('chair', chairs, true);
    this.bar = moving('chairBar', chairs, true);
    this.chairFar = moving('chairLod', chairs, false);
    this.cabin = moving('cabin', cabins, true);
    this.doorL = moving('cabinDoorL', cabins, false);
    this.doorR = moving('cabinDoorR', cabins, false);
    this.cabinFar = moving('cabinLod', cabins, false);
    this.grip = moving('tbar', bars, false);
    this.anchor = moving('tbarBar', bars, true);
    this.wheels = moving('bullwheel', lines.length * 2, false);
    this.glass = add(this.moving, model('cabinGlass'), this.glassMaterial, cabins, false, false);
    this.doorGlassL = add(this.moving, model('cabinDoorGlassL'), this.glassMaterial, cabins, false, false);
    this.doorGlassR = add(this.moving, model('cabinDoorGlassR'), this.glassMaterial, cabins, false, false);
    for (const p of [this.glass, this.doorGlassL, this.doorGlassR]) p.mesh.renderOrder = 3;
    const seated = buildSeatedRider();
    const lamp = buildCabinLamp();
    const standing = buildStandingRider();
    const cord = buildCordGeometry();
    const cable = buildCableGeometry(lines.map((l) => l.data));
    this.own.push(lamp, seated, standing, cord, cable);
    this.lamp = add(this.moving, lamp, m, cabins, false, false);
    this.seated = add(this.moving, seated, m, seats, true, true);
    this.standing = add(this.moving, standing, m, seats, true, true);
    this.cord = add(this.moving, cord, m, bars, false, false);
    this.tubes = add(this.still, model('towerTube'), m, towers, false, true);
    this.heads = {
      chair: add(this.still, model(HEADS.chair), m, towersOf('chair'), false, true),
      gondola: add(this.still, model(HEADS.gondola), m, towersOf('gondola'), false, true),
      tbar: add(this.still, model(HEADS.tbar), m, towersOf('tbar'), false, true),
    };
    // Glava vučnice je mala pa joj daleka inačica ne treba.
    this.headsFar = {
      chair: add(this.still, model('towerHeadChairLod'), m, towersOf('chair'), false, false),
      gondola: add(this.still, model('towerHeadGondolaLod'), m, towersOf('gondola'), false, false),
      tbar: this.heads.tbar,
    };
    this.bases = add(this.still, model('towerBase'), m, towers, false, false);
    this.cables = new Mesh(cable, this.cableMaterial);
    this.cables.renderOrder = 2;
    this.cables.onBeforeRender = (renderer, _scene, camera) => {
      // Širina jedne točke zaslona na metru udaljenosti; u shaderu drži uže vidljivim i na kilometar.
      const e = camera.projectionMatrix.elements;
      this.cableMaterial.userData.pixel.value = 2 / (e[5]! * renderer.getDrawingBufferSize(this.cableMaterial.userData.size).y);
    };
    scene.add(this.cables);
    for (const line of lines) {
      this.addTowers(line.data);
      this.addWheel(line, (line.topArcStart + line.topArcEnd) / 2);
      this.addWheel(line, (line.bottomArcStart + line.bottomArcEnd) / 2);
    }
  }

  private addTowers(lift: LiftData): void {
    for (const t of lift.towers) {
      const q = new Quaternion().setFromAxisAngle(UP, t.heading);
      const top = t.y + t.height;
      const at = new Vector3(t.x, top, t.z);
      const ground = new Vector3(t.x, t.y, t.z);
      this.towers.push({
        x: t.x, y: top, z: t.z, kind: lift.kind,
        tube: new Matrix4().compose(ground, q, new Vector3(1, t.height - TUBE_CUT[lift.kind], 1)),
        head: new Matrix4().compose(at, q, ONE),
        base: new Matrix4().compose(ground, q, ONE),
      });
    }
  }

  private addWheel(line: LiftLine, s: number): void {
    // Sredina luka udaljena je od osi za polumjer, prema unutrašnjosti petlje.
    line.table.sample(s, this.rope);
    const inward = -doorSide(line) * line.data.bullwheelRadius;
    this.wheelCentre.push(new Vector3(this.rope.x + Math.cos(this.rope.heading) * inward, this.rope.y, this.rope.z - Math.sin(this.rope.heading) * inward));
  }

  update(dt: number, focus: Vec3, ride: RideController): void {
    this.refreshTowers(focus);
    for (let k = 0; k < this.moving.length; k++) this.moving[k]!.begin();
    for (let l = 0; l < this.lines.length; l++) {
      const line = this.lines[l]!;
      this.spinWheels(dt, l, line, focus);
      for (let i = 0; i < line.count; i++) this.drawCarrier(line, l, i, focus, ride);
    }
    for (let k = 0; k < this.moving.length; k++) this.moving[k]!.end();
  }

  /** Stupovi miruju, pa se razina detalja bira samo kad se promatrač osjetno pomakne. */
  private refreshTowers(focus: Vec3): void {
    if (this.lastFocus.distanceToSquared(this.vec.set(focus.x, focus.y, focus.z)) < 64) return;
    this.lastFocus.copy(this.vec);
    for (const p of this.still) p.begin();
    for (const t of this.towers) {
      const d = Math.hypot(t.x - focus.x, t.y - focus.y, t.z - focus.z);
      if (d > this.detail.far) continue;
      this.tubes.push(t.tube);
      const near = d < this.detail.towers;
      (near ? this.heads : this.headsFar)[t.kind].push(t.head);
      if (near) this.bases.push(t.base);
    }
    for (const p of this.still) p.end();
  }

  private spinWheels(dt: number, l: number, line: LiftLine, focus: Vec3): void {
    const r = line.data.bullwheelRadius;
    const angle = wrap(this.wheelAngle[l]! + (dt * line.lineSpeed) / r, Math.PI * 2);
    this.wheelAngle[l] = angle;
    // Uže s vanjske strane ide uz planinu; vrata su s iste strane, pa ona daju smjer vrtnje.
    this.quat.setFromAxisAngle(UP, angle * this.side[l]!);
    for (let k = 0; k < 2; k++) {
      const at = this.wheelCentre[l * 2 + k]!;
      if (Math.hypot(at.x - focus.x, at.y - focus.y, at.z - focus.z) > this.detail.riders) continue;
      this.wheels.push(this.body.compose(at, this.quat, this.dir.set(r, 1, r)));
    }
  }

  private drawCarrier(line: LiftLine, l: number, i: number, focus: Vec3, ride: RideController): void {
    const c = this.pose;
    line.carrier(i, c);
    const d = Math.hypot(c.x - focus.x, c.y - focus.y, c.z - focus.z);
    if (d > this.detail.far) return;
    const mine = ride.line === line && ride.carrier === i;
    const near = d < this.detail.near;
    const phase = line.phaseOf(i);
    const untilBoard = line.period - phase;
    const lap = line.lapOf(i) + (untilBoard < NPC_APPROACH ? 1 : 0);
    const mask = mine || d > this.detail.riders ? 0 : line.npcSeats(i, lap);
    this.quat.setFromEuler(this.euler.set(c.swing, c.heading, c.roll));
    this.body.compose(this.vec.set(c.x, c.y, c.z), this.quat, ONE);
    if (line.data.kind === 'chair') this.drawChair(line.bar(i, mine ? ride.aboard > 0 : mask !== 0), near);
    else if (line.data.kind === 'gondola') this.drawCabin(line.door(i), this.side[l]!, near);
    else this.drawTow(line, near, mine && ride.aboard > 0 ? ride : null, phase, mask);
    if (mask) this.drawRiders(line, l, i, lap, mask, phase, untilBoard);
  }

  private drawChair(bar: number, near: boolean): void {
    if (!near) {
      this.chairFar.push(this.body);
      return;
    }
    this.chair.push(this.body);
    this.tilt.setFromAxisAngle(RIGHT, BAR_OPEN_ANGLE * (1 - bar));
    this.bar.push(this.part.multiplyMatrices(this.body, this.local.compose(BAR_PIVOT, this.tilt, ONE)));
  }

  private drawCabin(door: number, side: 1 | -1, near: boolean): void {
    // Vrata su modelirana desno; kad je peron lijevo, okrene se cijela kabina.
    if (side < 0) this.body.multiply(this.local.makeRotationY(Math.PI));
    if (!near) {
      this.cabinFar.push(this.body);
      // Daleka kabina ima neprozirne prozore, pa noću svijetli cijeli njihov pojas.
      if (this.night) this.lamp.push(this.part.multiplyMatrices(this.body, this.windowBand));
      return;
    }
    this.lamp.push(this.body);
    this.cabin.push(this.body);
    this.glass.push(this.body);
    const open = door * DOOR_TRAVEL;
    this.doorL.push(this.part.multiplyMatrices(this.body, this.local.makeTranslation(0, 0, -open)));
    this.doorGlassL.push(this.part);
    this.doorR.push(this.part.multiplyMatrices(this.body, this.local.makeTranslation(0, 0, open)));
    this.doorGlassR.push(this.part);
  }

  /** Sidro slobodno visi pod kućištem, a kad vuče, napeto je između užeta i bedara skijaša. */
  private drawTow(line: LiftLine, near: boolean, ride: RideController | null, phase: number, mask: number): void {
    const c = this.pose;
    this.grip.push(this.body);
    if (!near) return;
    this.vec.set(0, -TBAR_BOX, 0).applyMatrix4(this.body);
    const bx = this.vec.x;
    const by = this.vec.y;
    const bz = this.vec.z;
    let use = 0;
    let trail = TOW_START;
    if (ride) {
      use = ride.aboard;
      trail = ride.trail;
    } else if (mask) {
      trail = towTrail(line, phase);
      const released = phase - line.unloadTime;
      use = released > 0 ? 1 - smooth(released / 1.4) : smooth(phase / 0.5);
    }
    // Donji kraj šipke, kod bedara skijaša.
    let x = bx;
    let y = by - TBAR_HANG - STICK;
    let z = bz;
    if (use > 0) {
      line.table.sample(c.s - trail - 0.16, this.rope);
      const thigh = this.mountain.height(this.rope.x, this.rope.z) + 0.78;
      x += (this.rope.x - x) * use;
      y += (thigh - y) * use;
      z += (this.rope.z - z) * use;
    }
    this.dir.set(bx - x, by - y, bz - z);
    const reach = this.dir.length();
    this.dir.multiplyScalar(1 / Math.max(0.01, reach));
    this.tilt.setFromUnitVectors(UP, this.dir).multiply(this.quat.setFromAxisAngle(UP, c.heading));
    this.vec.set(x + this.dir.x * STICK, y + this.dir.y * STICK, z + this.dir.z * STICK);
    this.anchor.push(this.part.compose(this.vec, this.tilt, ONE));
    this.cord.push(this.part.compose(this.vec, this.tilt, this.dir.set(1, Math.max(0.02, reach - STICK), 1)));
  }

  private drawRiders(line: LiftLine, l: number, i: number, lap: number, mask: number, phase: number, untilBoard: number): void {
    const { kind } = line.data;
    const approaching = untilBoard < NPC_APPROACH;
    const since = phase - line.unloadTime;
    if (!approaching && since > NPC_LEAVE) return;
    for (let k = 0; k < line.places; k++) {
      if (!(mask & (1 << k))) continue;
      const suit = SUITS[Math.floor(hash01(l * 97 + k, i, lap) * SUITS.length)]!;
      const right = line.seatOffset(k);
      if (kind === 'gondola') {
        if (!approaching && since < 0) this.pushCabinRider(k, line.geometry.drop, suit);
      } else if (approaching) this.pushApproach(line, this.side[l]!, right, untilBoard, suit);
      else if (since > 0) this.pushLeaving(line, right, since, suit);
      else if (kind === 'chair') {
        this.part.multiplyMatrices(this.body, this.local.makeTranslation(right, -line.geometry.drop, 0));
        this.seated.push(this.part, suit);
      } else {
        line.table.sample(this.pose.s - towTrail(line, phase), this.rope);
        const h = this.rope.heading;
        this.pushStanding(this.rope.x + Math.cos(h) * right, this.rope.z - Math.sin(h) * right, h, 1, suit);
      }
    }
  }

  /** Dvije klupe okrenute jedna prema drugoj. */
  private pushCabinRider(k: number, drop: number, suit: Color): void {
    const back = k % 2 === 0;
    const side = ((k >> 1) - 1.5) * 0.4;
    this.local.makeRotationY(back ? 0 : Math.PI).setPosition(side, -drop + 0.5, back ? 0.72 : -0.72);
    this.seated.push(this.part.multiplyMatrices(this.body, this.local), suit);
  }

  /** Skijaši iz reda kližu na crtu; put je funkcija vremena do sjedala, pa ne treba pamtiti stanje. */
  private pushApproach(line: LiftLine, side: number, right: number, until: number, suit: Color): void {
    const q = line.data.queue;
    line.table.sample(0, this.rope);
    const h = this.rope.heading;
    const mx = this.rope.x + Math.cos(h) * right;
    const mz = this.rope.z - Math.sin(h) * right;
    // Vlastita traka uz red, da ne prolaze kroz igrača koji ondje čeka.
    const lane = right * 1.3 + side * 2.6;
    const sx = q.x + Math.cos(q.heading) * lane + Math.sin(q.heading) * 1.5;
    const sz = q.z - Math.sin(q.heading) * lane + Math.cos(q.heading) * 1.5;
    const w = smooth((NPC_APPROACH - until) / (NPC_APPROACH - 1));
    const course = Math.atan2(sx - mx, sz - mz);
    const heading = course + angleDelta(course, h) * smooth((w - 0.6) / 0.4);
    this.pushStanding(sx + (mx - sx) * w, sz + (mz - sz) * w, heading, smooth((NPC_APPROACH - until) / 0.5), suit);
  }

  private pushLeaving(line: LiftLine, right: number, since: number, suit: Color): void {
    const e = line.data.exit;
    line.table.sample(line.unloadAt, this.rope);
    const h = this.rope.heading;
    const sx = this.rope.x + Math.cos(h) * right;
    const sz = this.rope.z - Math.sin(h) * right;
    const dist = Math.hypot(e.x - sx, e.z - sz);
    const speed = 2.6;
    const reach = dist / speed;
    if (since < reach) {
      // Kvadratna Bézierova krivulja: iz smjera užeta u smjer izlaza.
      const t = since / reach;
      const cx = sx - Math.sin(h) * dist * 0.45;
      const cz = sz - Math.cos(h) * dist * 0.45;
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      this.pushStanding(a * sx + b * cx + c * e.x, a * sz + b * cz + c * e.z, h + angleDelta(h, e.heading) * smooth(t), 1, suit);
      return;
    }
    const run = (since - reach) * speed;
    const vanish = 1 - smooth((since - NPC_LEAVE + 0.6) / 0.6);
    this.pushStanding(e.x - Math.sin(e.heading) * run, e.z - Math.cos(e.heading) * run, e.heading, vanish, suit);
  }

  private pushStanding(x: number, z: number, heading: number, scale: number, suit: Color): void {
    if (scale <= 0.01) return;
    this.quat.setFromAxisAngle(UP, heading);
    this.standing.push(this.part.compose(this.vec.set(x, this.mountain.height(x, z), z), this.quat, this.dir.set(scale, scale, scale)), suit);
  }

  /** Svjetiljke u modelima pali zajednički materijal; ovdje se mijenja samo ono što je vlastito. */
  setNight(on: boolean): void {
    this.night = on;
    this.glassMaterial.color.setHex(on ? 0x3c4654 : 0x9fc4d8);
    this.glassMaterial.emissive.setHex(on ? 0x6a4a28 : 0x000000);
  }

  dispose(): void {
    for (const p of this.moving) p.dispose();
    for (const p of this.still) p.dispose();
    this.scene.remove(this.cables);
    for (const g of this.own) g.dispose();
    this.glassMaterial.dispose();
    this.cableMaterial.dispose();
  }
}

/** Zaostatak vučenog skijaša za hvataljkom u ustaljenoj vožnji i pri polasku. */
function towTrail(line: LiftLine, phase: number): number {
  return TOW_START + line.lineSpeed * TOW_LAG * (1 - Math.exp(-phase / TOW_LAG));
}

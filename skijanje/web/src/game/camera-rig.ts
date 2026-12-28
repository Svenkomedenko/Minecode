import { MathUtils, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CameraMode, IMountain, LiftRide, SkierState } from '../shared/contracts';

const UP = new Vector3(0, 1, 0);

/** Eksponencijalno prigušenje neovisno o broju sličica. */
const damp = (a: number, b: number, rate: number, dt: number): number => a + (b - a) * (1 - Math.exp(-rate * dt));

function dampAngle(a: number, b: number, rate: number, dt: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-rate * dt));
}

/**
 * Kamera igre. Treće lice prati smjer gibanja, a ne smjer skija, jer se skije u plugu i bočnom
 * kočenju okreću mnogo brže nego što je pogledu ugodno.
 */
export class CameraRig {
  private yaw = 0;
  private distance = 5;
  private height = 2;
  private fov = 72;
  private roll = 0;
  private bump = 0;
  private bumpVel = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private readonly pos = new Vector3();
  private readonly target = new Vector3();
  private readonly dir = new Vector3();
  private readonly q = new Quaternion();
  private menuTime = 0;
  private fall = 0;

  constructor(private readonly camera: PerspectiveCamera, private readonly mountain: IMountain) {}

  snap(s: SkierState): void {
    this.yaw = s.heading;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.roll = 0;
    this.pos.set(0, -1e4, 0);
  }

  follow(dt: number, s: SkierState, mode: CameraMode, look: { yaw: number; pitch: number }, baseFov: number, calm: boolean, back: boolean): void {
    const cam = this.camera;
    const horizontal = Math.hypot(s.vel.x, s.vel.z);
    const travel = horizontal > 1.5 ? Math.atan2(-s.vel.x, -s.vel.z) : s.heading;
    this.yaw = dampAngle(this.yaw, travel, horizontal > 1.5 ? 4.2 : 2.4, dt);
    this.lookYaw = damp(this.lookYaw, look.yaw + (back ? Math.PI : 0), 14, dt);
    this.lookPitch = damp(this.lookPitch, look.pitch, 14, dt);

    const k = MathUtils.clamp((s.speed - 6) / 26, 0, 1);
    this.fov = damp(this.fov, baseFov + (calm ? 0 : k * 15), 3, dt);

    if (s.landing > 1.5) this.bumpVel -= Math.min(s.landing, 8) * 0.35;
    this.bumpVel += (-120 * this.bump - 15 * this.bumpVel) * dt;
    this.bump = MathUtils.clamp(this.bump + this.bumpVel * dt, -0.35, 0.2);

    if (mode === 'first') {
      const eye = 1.66 - s.tuck * 0.52 - s.crouch * 0.28;
      const yaw = this.yaw + this.lookYaw;
      const slope = Math.asin(MathUtils.clamp(horizontal > 1.5 ? s.vel.y / Math.max(s.speed, 1) : 0, -0.7, 0.4));
      const pitch = slope * 0.55 - 0.08 + this.lookPitch;
      this.pos.set(s.pos.x + s.normal.x * eye * 0.25, s.pos.y + eye + this.bump, s.pos.z + s.normal.z * eye * 0.25);
      // Tijelo se naginje prema središtu zavoja, pa se i oči pomiču; horizont se naginje tek neznatno.
      this.pos.x += Math.cos(s.heading) * Math.sin(s.lean) * 0.75;
      this.pos.z -= Math.sin(s.heading) * Math.sin(s.lean) * 0.75;
      this.roll = damp(this.roll, calm ? 0 : -s.lean * 0.22, 6, dt);
      cam.position.copy(this.pos);
      cam.rotation.set(pitch, yaw, this.roll, 'YXZ');
    } else {
      this.distance = damp(this.distance, 4.7 + k * 1.5 + (s.mode === 'fallen' ? 1.5 : 0), 2.5, dt);
      this.height = damp(this.height, 2.05 + k * 0.2 - s.tuck * 0.3, 2.5, dt);
      const yaw = this.yaw + this.lookYaw;
      const pitch = MathUtils.clamp(this.lookPitch, -0.5, 1.1);
      const flat = Math.cos(pitch) * this.distance;
      this.dir.set(Math.sin(yaw) * flat, this.height - Math.sin(pitch) * this.distance, Math.cos(yaw) * flat);
      // Na strmini kamera ide i u visinu, inače bi je padina iza skijaša zaklonila.
      const behind = this.mountain.terrainHeight(s.pos.x + this.dir.x, s.pos.z + this.dir.z);
      const want = s.pos.y + this.dir.y + Math.max(0, behind - s.pos.y) * 0.82;
      this.target.set(s.pos.x + this.dir.x, Math.max(want, behind + 0.9) + this.bump * 0.6, s.pos.z + this.dir.z);
      if (this.pos.distanceToSquared(this.target) > 900) this.pos.copy(this.target);
      // Zakret i udaljenost već su prigušeni; dodatno kašnjenje položaja pri brzini bi skijaša izguralo iz slike.
      this.pos.x = this.target.x;
      this.pos.z = this.target.z;
      this.pos.y = damp(this.pos.y + s.vel.y * dt, this.target.y, 10, dt);
      const floor = this.mountain.terrainHeight(this.pos.x, this.pos.z) + 0.7;
      if (this.pos.y < floor) this.pos.y = floor;
      this.roll = damp(this.roll, calm ? 0 : -s.lean * 0.07, 4, dt);
      cam.position.copy(this.pos);
      const ahead = 2 + k * 5;
      // Pogled prati nagib padine, pa skije ostaju u slici i na strmini.
      this.fall = damp(this.fall, MathUtils.clamp(horizontal > 1.5 ? s.vel.y / horizontal : 0, -0.8, 0.3), 3, dt);
      this.target.set(s.pos.x - Math.sin(yaw) * ahead, s.pos.y + 0.95 + this.fall * ahead * 0.75, s.pos.z - Math.cos(yaw) * ahead);
      cam.up.copy(UP);
      cam.lookAt(this.target);
      cam.quaternion.multiply(this.q.setFromAxisAngle(this.dir.set(0, 0, 1), this.roll));
    }
    this.apply(this.fov);
  }

  ride(dt: number, r: LiftRide, mode: CameraMode, look: { yaw: number; pitch: number }, baseFov: number): void {
    this.lookYaw = damp(this.lookYaw, look.yaw, 12, dt);
    this.lookPitch = damp(this.lookPitch, look.pitch, 12, dt);
    this.yaw = dampAngle(this.yaw, r.heading, 3, dt);
    const yaw = this.yaw + this.lookYaw;
    if (mode === 'first') {
      this.camera.position.set(r.eye.x, r.eye.y, r.eye.z);
      this.camera.rotation.set(this.lookPitch - 0.04, yaw, 0, 'YXZ');
    } else {
      const flat = Math.cos(this.lookPitch) * 6.5;
      this.pos.set(r.eye.x + Math.sin(yaw) * flat, r.eye.y + 1.1 - Math.sin(this.lookPitch) * 6.5, r.eye.z + Math.cos(yaw) * flat);
      this.pos.y = Math.max(this.pos.y, this.mountain.terrainHeight(this.pos.x, this.pos.z) + 0.8);
      this.camera.position.copy(this.pos);
      this.camera.up.copy(UP);
      this.camera.lookAt(this.target.set(r.eye.x, r.eye.y - 0.2, r.eye.z));
    }
    this.apply(damp(this.camera.fov, baseFov, 4, dt));
  }

  /** Spor prelet iza izbornika: kruži oko gornjeg dijela planine. */
  menu(dt: number, still: boolean): void {
    this.menuTime += still ? 0 : dt;
    const a = -0.35 + Math.sin(this.menuTime * 0.022) * 0.5;
    const x = 40 + Math.sin(a) * 620;
    const z = -520 + Math.cos(a) * 620;
    const y = this.mountain.terrainHeight(x, z) + 46 + Math.sin(this.menuTime * 0.05) * 6;
    this.camera.position.set(x, y, z);
    this.camera.up.copy(UP);
    this.camera.lookAt(this.target.set(30, 1640, -960));
    this.apply(52);
  }

  private apply(fov: number): void {
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

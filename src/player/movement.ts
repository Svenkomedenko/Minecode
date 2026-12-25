import {
  B, VOID_Y,
  type Body, type IEventBus, type IWorld, type InputFrame,
} from '../shared';
import { fitsAt, groundBlock, IS_LIQUID, physics, WATER_TOP } from './physics';

const WALK = 4.4;
const SPRINT = 6.4;
const CAREFUL = 1.7;
const SWIM = 2.5;
const SWIM_FAST = 3.6;
const FLY = 9;
const FLY_FAST = 17;
const FLY_VERTICAL = 7;

const GRAVITY = 26;
const JUMP_HEIGHT = 1.25;
const JUMP_SPEED = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
const MAX_FALL = 50;

/** Brzina približavanja željenoj brzini (1/s): veći broj = čvršće upravljanje. */
const GRIP_GROUND = 12;
const GRIP_AIR = 4;
const GRIP_AIR_IDLE = 1;
const GRIP_WATER = 5;
const GRIP_FLY = 7;

const COYOTE = 0.1;
const JUMP_BUFFER = 0.13;
/** Najdulji korak simulacije; dug okvir se dijeli da luk skoka ne ovisi o broju sličica. */
const MAX_STEP = 1 / 60;

/** Dubina nogu ispod površine pri mirnom plutanju: oči su tada nad vodom. */
const FLOAT_DEPTH = 1.35;
const WADE_DEPTH = 1.2;
const SURFACE_DEPTH = 1.9;
/** Strmi pogled dolje na površini znači zaron. */
const DIVE_PITCH = -0.5;
/** Najviša obala u odnosu na površinu vode na koju se igrač može izvući (1 blok iznad razine). */
const MAX_BANK = 1.2;

const STRIDE_WALK = 2.1;
const STRIDE_SPRINT = 2.6;
const MIN_FALL = 0.2;
/** Ispod ove visine pad se zaustavlja; igrača tada na otok vraćaju sustavi. */
const VOID_FLOOR = VOID_Y - 40;
const EDGE_GUARD = { edgeGuard: true } as const;

/** Kretanje igrača: hod, skok, plivanje i let. */
export class Movement {
  flying = false;
  sprinting = false;
  private peakY = 0;
  private sinceGround = Infinity;
  private jumpBuffer = 0;
  private jumpHeld = false;
  /** Odskok iz vode: do vrha luka otpor vode ne djeluje. */
  private leaping = false;
  private stride = 0;
  private wasInWater: boolean | null = null;
  private wasOnGround = true;
  private voidSent = false;
  private hitX = false;
  private hitZ = false;

  constructor(private readonly world: IWorld, private readonly bus: IEventBus, private readonly body: Body) {}

  reset(): void {
    const { vel, pos } = this.body;
    vel.x = vel.y = vel.z = 0;
    this.peakY = pos.y;
    this.sinceGround = Infinity;
    this.jumpBuffer = 0;
    this.leaping = false;
    this.stride = 0;
    this.wasInWater = null;
    this.wasOnGround = true;
    this.voidSent = false;
    this.hitX = this.hitZ = false;
  }

  toggleFly(): void {
    this.flying = !this.flying;
    // Mali odskok pokazuje da je let uključen i odvaja igrača od tla.
    if (this.flying && this.body.onGround) this.body.vel.y = 3;
  }

  update(dt: number, input: InputFrame, yaw: number, pitch: number): void {
    if (input.jump && !this.jumpHeld) this.jumpBuffer = JUMP_BUFFER;
    this.jumpHeld = input.jump;
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
    for (let i = 0; i < steps; i++) this.step(dt / steps, input, yaw, pitch);
  }

  private step(h: number, input: InputFrame, yaw: number, pitch: number): void {
    const { body } = this;
    const { vel, pos } = body;
    const scale = 1 / Math.max(1, Math.hypot(input.moveX, input.moveZ));
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const wishX = (input.moveX * cos - input.moveZ * sin) * scale;
    const wishZ = (-input.moveX * sin - input.moveZ * cos) * scale;
    const moving = wishX !== 0 || wishZ !== 0;
    const inWater = body.inWater && !this.flying;
    const careful = input.descend && !this.flying && !inWater;

    this.sprinting = input.sprint && input.moveZ > 0.3 && !careful;
    const speed = this.flying ? (this.sprinting ? FLY_FAST : FLY)
      : inWater ? (this.sprinting ? SWIM_FAST : SWIM)
      : careful ? CAREFUL
      : this.sprinting ? SPRINT : WALK;
    const grip = this.flying ? GRIP_FLY
      : inWater ? GRIP_WATER
      : body.onGround ? GRIP_GROUND
      : moving ? GRIP_AIR : GRIP_AIR_IDLE;
    const blend = 1 - Math.exp(-grip * h);
    vel.x += (wishX * speed - vel.x) * blend;
    vel.z += (wishZ * speed - vel.z) * blend;

    if (this.leaping && (vel.y <= 0 || body.onGround)) this.leaping = false;
    let gravity = 0;
    if (this.flying) {
      const lift = (Number(input.jump) - Number(input.descend)) * FLY_VERTICAL;
      vel.y += (lift - vel.y) * blend;
    } else if (inWater && !this.leaping) {
      this.swim(h, input, pitch, speed, wishX, wishZ);
      if (this.leaping) gravity = GRAVITY;
    } else {
      gravity = GRAVITY;
      this.tryJump(input, wishX, wishZ, speed);
    }

    // Polovica ubrzanja prije i polovica poslije pomaka daje točnu parabolu bez obzira na korak.
    vel.y = Math.max(-MAX_FALL, vel.y - (gravity * h) / 2);
    const x = pos.x;
    const z = pos.z;
    const falling = vel.y < 0;
    const edgeGuard = careful && body.onGround;
    const hit = physics.moveBody(this.world, body, h, edgeGuard ? EDGE_GUARD : undefined);
    this.hitX = hit.hitX;
    this.hitZ = hit.hitZ;
    if (body.onGround) vel.y = 0;
    else vel.y -= (gravity * h) / 2;

    if (this.flying && input.descend && hit.hitY && falling) this.flying = false;
    if (pos.y < VOID_FLOOR && !this.flying) {
      pos.y = VOID_FLOOR;
      vel.y = 0;
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - h);
    this.sinceGround = body.onGround ? 0 : this.sinceGround + h;
    this.report(Math.hypot(pos.x - x, pos.z - z));
  }

  private tryJump(input: InputFrame, wishX: number, wishZ: number, speed: number): void {
    const { body } = this;
    const pressed = this.jumpBuffer > 0 && this.sinceGround <= COYOTE;
    const auto = input.autoJump === true && !input.descend && input.moveZ > 0.3 && body.onGround
      && this.ledge(wishX, wishZ, 0.1 + speed * 0.06, body.pos.y + 1.01, false) !== null;
    if (!pressed && !auto && !(input.jump && body.onGround)) return;
    body.vel.y = JUMP_SPEED;
    this.jumpBuffer = 0;
    this.sinceGround = Infinity;
    this.leaping = body.inWater;
    this.bus.emit('player:jump', {});
  }

  private swim(h: number, input: InputFrame, pitch: number, speed: number, wishX: number, wishZ: number): void {
    const { body } = this;
    const { vel, pos } = body;
    const surface = this.waterSurface();
    const depth = surface - pos.y;
    if (body.onGround && depth < WADE_DEPTH) {
      this.tryJump(input, wishX, wishZ, speed);
      if (this.leaping) return;
    }
    if ((input.jump || input.autoJump === true) && depth < SURFACE_DEPTH) {
      const bank = this.ledge(wishX, wishZ, 0.1, surface + MAX_BANK, true);
      if (bank !== null) {
        vel.y = Math.sqrt(2 * GRAVITY * (bank - pos.y + 0.2));
        this.leaping = true;
        return;
      }
    }
    let rise = Math.min(1.2, Math.max(-1.5, (depth - FLOAT_DEPTH) * 3));
    if (input.moveZ > 0 && (body.submerged || pitch < DIVE_PITCH)) rise = Math.sin(pitch) * speed * input.moveZ;
    if (input.descend) rise = -3;
    if (input.jump) rise = Math.min(3.2, (depth - 0.95) * 8);
    vel.y += (rise - vel.y) * (1 - Math.exp(-GRIP_WATER * h));
  }

  private waterSurface(): number {
    const { pos, height } = this.body;
    const x = Math.floor(pos.x);
    const z = Math.floor(pos.z);
    let y = Math.floor(pos.y);
    // Noge mogu biti u zraku ispod vode; tada voda počinje na visini struka.
    if (IS_LIQUID[this.world.getBlock(x, y, z)] !== 1) y = Math.floor(pos.y + height * 0.4);
    while (IS_LIQUID[this.world.getBlock(x, y + 1, z)] === 1) y++;
    return y + WATER_TOP;
  }

  /** Visina najniže police ispred igrača na koju može stati, ili null ako prepreke nema ili je previsoka. */
  private ledge(wishX: number, wishZ: number, reach: number, maxTop: number, touching: boolean): number | null {
    // Prepreka se broji samo kad joj igrač ide ususret, ne kad klizi uz nju.
    const alongX = Math.abs(wishX) > 0.5 && (!touching || this.hitX) ? this.ledgeAt(Math.sign(wishX) * reach, 0, maxTop) : null;
    return alongX ?? (Math.abs(wishZ) > 0.5 && (!touching || this.hitZ) ? this.ledgeAt(0, Math.sign(wishZ) * reach, maxTop) : null);
  }

  private ledgeAt(dx: number, dz: number, maxTop: number): number | null {
    const { world, body } = this;
    const { x, y, z } = body.pos;
    if (fitsAt(world, body, x + dx, y, z + dz)) return null;
    for (let top = Math.floor(y + 1e-4) + 1; top <= maxTop; top++) {
      if (!fitsAt(world, body, x, top, z)) return null;
      if (fitsAt(world, body, x + dx, top, z + dz)) return top;
    }
    return null;
  }

  private report(moved: number): void {
    const { body, bus } = this;
    const { pos } = body;
    if (this.wasInWater !== null && this.wasInWater !== body.inWater) bus.emit('player:splash', { entering: body.inWater });
    this.wasInWater = body.inWater;

    if (this.flying || body.inWater) this.peakY = pos.y;
    this.peakY = Math.max(this.peakY, pos.y);
    if (body.onGround) {
      const fall = this.peakY - pos.y;
      const block = groundBlock(this.world, body);
      // Bez bloka pod nogama tijelo drži neučitani chunk, a to nije pad.
      if (!this.wasOnGround && fall > MIN_FALL && block !== B.AIR)
        bus.emit('player:land', { fall, block, inWater: body.inWater });
      this.peakY = pos.y;
      this.stride += moved;
      if (this.stride >= (this.sprinting ? STRIDE_SPRINT : STRIDE_WALK)) {
        this.stride = 0;
        if (block !== B.AIR) bus.emit('player:step', { block, sprinting: this.sprinting });
      }
    }
    this.wasOnGround = body.onGround;

    if (pos.y < VOID_Y && !this.voidSent) {
      this.voidSent = true;
      bus.emit('player:void', {});
    }
  }
}

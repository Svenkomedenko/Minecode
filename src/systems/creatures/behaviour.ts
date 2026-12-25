import { B, type IBlockReader, type IPhysics, type IPlayer, type Rng } from '../../shared';
import { floorBelow, hasLineOfSight, isUnderSky, isWall } from './senses';
import type { Creature } from './species';

/** Pogled bića na svijet; popunjava ga Creatures. */
export interface Surroundings {
  readonly world: IBlockReader;
  readonly physics: IPhysics;
  readonly rng: Rng;
  readonly player: IPlayer;
  readonly night: boolean;
  /** Smije li se igrača napasti (živ je, u preživljavanju i izvan zaštićenog kruga). */
  readonly prey: boolean;
  /** Krug svjetiljke ili upaljenog svjetionika, kamo neprijatelji ne ulaze. */
  isHaven(x: number, y: number, z: number): boolean;
  /** Ozljeđuje igrača. */
  strike(damage: number): void;
  /** Javlja napad radi zvuka i učinaka. */
  announceAttack(c: Creature): void;
}

const GRAVITY = 22;
const HOP = 7.6;
const MAX_FALL = 28;
const THINK = 0.3;
const SIGHT = 28;
const MEMORY = 4;

const LEAP_RANGE = 6.5;
const LEAP_WINDUP = 0.9;
const LEAP_DAMAGE = 14;
const LEAP_MAX_SPEED = 11;
const LEAP_REST = 1.4;

const DRAIN_RANGE = 2.4;
const DRAIN_TIME = 1.4;
const DRAIN_DAMAGE = 9;
const DRAIN_HEAL = 5;

const CREATURE_MOVE = { creature: true } as const;
/** Odstupanja od željenog smjera koja biće redom isprobava. */
const DETOURS = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4] as const;

const face = (c: Creature, dx: number, dz: number): void => {
  if (dx !== 0 || dz !== 0) c.yaw = Math.atan2(-dx, -dz);
};

/** Skuplje odluke, nekoliko puta u sekundi. */
export function think(c: Creature, s: Surroundings): void {
  c.thinkIn = THINK * (0.8 + s.rng() * 0.4);
  const { pos } = c.body;
  if (c.hostile) {
    if (!s.night && isUnderSky(s.world, Math.floor(pos.x), Math.floor(pos.y + 0.5), Math.floor(pos.z))) {
      // Danje svjetlo rastjeruje noćna bića, svako u svojem trenutku.
      c.fadeIn -= THINK;
      if (c.fadeIn <= 0) c.gone = true;
    }
    look(c, s);
    if (c.stance === 'walk') hunt(c, s);
  } else if (c.alarm > 0 && c.kind === 'pahuljar') {
    const p = s.player.body.pos;
    steer(c, s, pos.x - p.x, pos.z - p.z, c.species.run);
  } else if (c.alarm > 0) {
    c.speed = 0;
  } else {
    roam(c, s);
  }
  if (c.species.hover > 0) c.hoverY = hoverHeight(c, s);
}

function look(c: Creature, s: Surroundings): void {
  const { pos } = c.body;
  const p = s.player.body;
  const dx = p.pos.x - pos.x;
  const dy = p.pos.y - pos.y;
  const dz = p.pos.z - pos.z;
  c.seesPlayer = s.prey && dx * dx + dy * dy + dz * dz < SIGHT * SIGHT && canReach(c, s);
  if (!c.seesPlayer) {
    c.unseenFor += THINK;
    return;
  }
  c.unseenFor = 0;
  c.lastSeen.x = p.pos.x;
  c.lastSeen.y = p.pos.y;
  c.lastSeen.z = p.pos.z;
  if (c.stance === 'walk' && c.cooldown <= 0 && c.kind === 'munjoskok' && c.body.onGround
    && Math.hypot(dx, dz) < LEAP_RANGE && Math.abs(dy) < 3 && !s.isHaven(pos.x, pos.y, pos.z)
    && floorBelow(s.world, Math.floor(p.pos.x), p.pos.y, Math.floor(p.pos.z), 3) !== null) {
    c.stance = 'windup';
    c.stanceAge = 0;
  }
}

/** Pravac od sredine bića do sredine igračeva tijela, bez zidova i zavjesa. */
function canReach(c: Creature, s: Surroundings): boolean {
  const { pos, height } = c.body;
  const p = s.player.body;
  return hasLineOfSight(s.world, pos.x, pos.y + height * 0.6, pos.z, p.pos.x, p.pos.y + p.height * 0.6, p.pos.z);
}

function hunt(c: Creature, s: Surroundings): void {
  const { pos } = c.body;
  if (s.isHaven(pos.x, pos.y, pos.z)) {
    // Zatečeno je u svjetlu (netko ga je upravo upalio): bježi od igrača dok ne izađe.
    steer(c, s, pos.x - s.player.body.pos.x, pos.z - s.player.body.pos.z, c.species.run);
    return;
  }
  if (!s.prey || c.unseenFor > MEMORY) {
    roam(c, s);
    return;
  }
  const dx = c.lastSeen.x - pos.x;
  const dz = c.lastSeen.z - pos.z;
  if (dx * dx + dz * dz < 1) c.speed = 0;
  else steer(c, s, dx, dz, c.blocked >= 2 ? c.species.walk : c.species.run);
}

function roam(c: Creature, s: Surroundings): void {
  c.planFor -= THINK;
  if (c.planFor > 0 && c.blocked < 2) {
    if (c.speed > 0) steer(c, s, c.dirX, c.dirZ, c.species.walk);
    return;
  }
  c.planFor = 1.5 + s.rng() * 3.5;
  if (s.rng() < 0.45) {
    c.speed = 0;
    c.blocked = 0;
    return;
  }
  const a = s.rng() * Math.PI * 2;
  steer(c, s, Math.sin(a), Math.cos(a), c.species.walk);
}

/** Bira prohodan smjer najbliži željenome; ako ga nema, biće stane. */
function steer(c: Creature, s: Surroundings, dx: number, dz: number, speed: number): void {
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) {
    c.speed = 0;
    return;
  }
  // Nakon dva uzaludna poskoka preprekom se više ne penje nego je zaobilazi.
  const from = c.blocked >= 2 ? 3 + Math.floor(s.rng() * 2) : 0;
  c.blocked = 0;
  for (let i = from; i < DETOURS.length; i++) {
    const a = DETOURS[i]!;
    const x = (dx * Math.cos(a) - dz * Math.sin(a)) / len;
    const z = (dx * Math.sin(a) + dz * Math.cos(a)) / len;
    if (!canStep(c, s, x, z)) continue;
    c.dirX = x;
    c.dirZ = z;
    c.speed = speed;
    return;
  }
  c.speed = 0;
}

/** Je li korak u smjeru siguran: ima tla, nije voda i ne vodi neprijatelja u svjetlo. */
function canStep(c: Creature, s: Surroundings, dx: number, dz: number): boolean {
  const { pos, width, inWater } = c.body;
  const reach = width / 2 + 0.4;
  const px = pos.x + dx * reach;
  const pz = pos.z + dz * reach;
  if (c.hostile && s.isHaven(px, pos.y, pz) && !s.isHaven(pos.x, pos.y, pos.z)) return false;
  if (c.species.maxDrop === Infinity) return true;
  const x = Math.floor(px);
  const z = Math.floor(pz);
  const floor = floorBelow(s.world, x, pos.y + 0.1, z, c.species.maxDrop + Math.ceil(c.species.hover));
  // Lebdeće biće odbačeno preko ruba smije se vratiti.
  if (floor === null) return c.species.hover > 0 && floorBelow(s.world, Math.floor(pos.x), pos.y, Math.floor(pos.z), 5) === null;
  return c.species.hover > 0 || inWater || s.world.getBlock(x, floor - 1, z) !== B.WATER;
}

function hoverHeight(c: Creature, s: Surroundings): number {
  const { pos } = c.body;
  const ground = floorBelow(s.world, Math.floor(pos.x), pos.y + 0.6, Math.floor(pos.z), 6);
  const low = ground === null ? null : ground + c.species.hover;
  if (c.hostile && c.unseenFor <= MEMORY) return Math.max(low ?? -Infinity, c.lastSeen.y + 0.2);
  return low ?? pos.y;
}

/** Jeftin dio, svaki okvir: kretanje, napad i sudari. */
export function act(c: Creature, s: Surroundings, dt: number): void {
  c.cooldown -= dt;
  c.stanceAge += dt;
  c.alarm = Math.max(0, c.alarm - dt);
  if (c.kind === 'munjoskok') leap(c, s);
  else if (c.kind === 'maglenka') drain(c, s, dt);
  else if (c.kind === 'mahovnjak') c.attack = c.alarm > 0 ? Math.min(1, c.attack + dt * 4) : Math.max(0, c.attack - dt * 1.5);
  move(c, s, dt);
}

function leap(c: Creature, s: Surroundings): void {
  const { pos, vel } = c.body;
  const p = s.player.body;
  const dx = p.pos.x - pos.x;
  const dz = p.pos.z - pos.z;
  if (c.stance === 'windup') {
    if (!s.prey || !c.seesPlayer) {
      endLeap(c, 0.5);
      return;
    }
    face(c, dx, dz);
    c.attack = Math.min(1, c.stanceAge / LEAP_WINDUP);
    if (c.attack < 1) return;
    const dist = Math.hypot(dx, dz);
    const t = Math.min(0.75, Math.max(0.4, dist / 8));
    const scale = Math.min(1, LEAP_MAX_SPEED / Math.max(dist / t, 0.01)) / t;
    vel.x = dx * scale;
    vel.z = dz * scale;
    vel.y = Math.min(11, Math.max(4, (GRAVITY * t) / 2 + (p.pos.y - pos.y) / t));
    c.stance = 'leap';
    c.stanceAge = 0;
    c.struck = false;
    s.announceAttack(c);
  } else if (c.stance === 'leap') {
    if (!c.struck && s.prey && touches(c, s, 0.25) && canReach(c, s)) {
      c.struck = true;
      s.strike(LEAP_DAMAGE);
      vel.x *= -0.2;
      vel.z *= -0.2;
    }
    if (c.stanceAge > 0.15 && (c.body.onGround || c.body.inWater || c.stanceAge > 3)) endLeap(c, LEAP_REST + s.rng());
  }
}

function endLeap(c: Creature, rest: number): void {
  c.stance = 'walk';
  c.attack = 0;
  c.cooldown = rest;
  c.speed = 0;
}

function touches(c: Creature, s: Surroundings, margin: number): boolean {
  const a = c.body;
  const b = s.player.body;
  const r = (a.width + b.width) / 2 + margin;
  return Math.abs(a.pos.x - b.pos.x) < r && Math.abs(a.pos.z - b.pos.z) < r
    && a.pos.y < b.pos.y + b.height + margin && a.pos.y + a.height > b.pos.y - margin;
}

function drain(c: Creature, s: Surroundings, dt: number): void {
  const p = s.player.body.pos;
  const { pos } = c.body;
  const close = s.prey && c.seesPlayer && c.cooldown <= 0
    && Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z) < DRAIN_RANGE;
  if (!close) {
    c.attack = Math.max(0, c.attack - dt * 2);
    return;
  }
  face(c, p.x - pos.x, p.z - pos.z);
  c.attack = Math.min(1, c.attack + dt / DRAIN_TIME);
  if (c.attack < 1) return;
  c.attack = 0;
  c.cooldown = 0.8;
  // Zid je mogao niknuti između dviju odluka.
  if (!canReach(c, s)) return;
  c.health = Math.min(c.maxHealth, c.health + DRAIN_HEAL);
  s.announceAttack(c);
  s.strike(DRAIN_DAMAGE);
}

function move(c: Creature, s: Surroundings, dt: number): void {
  const { pos, vel } = c.body;
  const walking = c.stance === 'walk' && c.stagger <= 0;
  c.stagger -= dt;
  let going = false;
  if (walking || c.stance === 'windup') {
    going = walking && c.speed > 0 && canStep(c, s, c.dirX, c.dirZ);
    if (walking && c.speed > 0 && !going) c.thinkIn = Math.min(c.thinkIn, 0.05);
    const k = Math.min(1, dt * 8);
    // Na rubu se staje odmah, bez zanošenja.
    vel.x = going ? vel.x + (c.dirX * c.speed - vel.x) * k : 0;
    vel.z = going ? vel.z + (c.dirZ * c.speed - vel.z) * k : 0;
    if (going) face(c, c.dirX, c.dirZ);
  }
  if (c.species.hover > 0) {
    c.climb -= dt;
    vel.y = c.climb > 0 ? 2 : Math.min(2.5, Math.max(-2.5, (c.hoverY - pos.y) * 3));
  } else {
    vel.y = Math.max(-MAX_FALL, vel.y - GRAVITY * dt);
    if (c.body.inWater) vel.y = Math.min(2, Math.max(vel.y, -1) + GRAVITY * 1.6 * dt);
  }
  const grounded = c.body.onGround;
  const hit = s.physics.moveBody(s.world, c.body, dt, CREATURE_MOVE);
  if (!going || !(hit.hitX || hit.hitZ)) return;
  if (c.species.hover > 0) {
    // Penje se samo dok ima mjesta iznad glave, inače bi zapelo pod stropom.
    if (isWall(s.world, Math.floor(pos.x), Math.floor(pos.y + c.body.height + 0.2), Math.floor(pos.z))) c.blocked = 2;
    else c.climb = 0.5;
  } else if (grounded) {
    vel.y = HOP;
    c.blocked++;
  }
}

import {
  B, VOID_Y, mulberry32,
  type CreatureKind, type CreatureState, type GameMode, type IBlockReader, type ICreatures, type IEventBus, type IPhysics,
  type IPlayer, type IWorld, type Rng, type Vec3,
} from '../../shared';
import type { Beacons } from '../beacons';
import type { Clock } from '../clock';
import type { Inventory } from '../inventory';
import type { Landmarks } from '../landmarks';
import type { Vitals } from '../vitals';
import { act, think, type Surroundings } from './behaviour';
import { MAX_PASSIVE, Spawner, hostileCap, type SpawnSite } from './spawner';
import { Creature, SPECIES } from './species';

/** Polumjer oko svjetiljke u koji noćna bića ne ulaze. */
const LANTERN_HAVEN = 9;
const HEARTH_GLOW = 7;
const FORGET_DISTANCE = 56;
const SPAWN_TICK = 1;
const SPAWN_TRIES = 5;
/** Nakon prvog naseljavanja mirna se bića obnavljaju sporije, da plijen ne bude neograničen. */
const PASSIVE_REFILL = 12;
const HOSTILE_EVERY = 6;
const MAX_CAVE = 2;
/** Noćno biće koje ovoliko sekundi ne vidi igrača, a daleko je, ustupa mjesto novome. */
const STRANDED_AFTER = 40;
const STRANDED_DISTANCE = 14;
const MAX_STEP = 0.1;
const SHELL_FACTOR = 0.3;
const AIM_MARGIN = 0.1;

export interface CreatureDeps {
  world: IWorld;
  bus: IEventBus;
  physics: IPhysics;
  mode: GameMode;
  inventory: Inventory;
  vitals: Vitals;
  clock: Clock;
  beacons: Beacons;
  landmarks: Landmarks;
}

export class Creatures implements ICreatures, Surroundings {
  readonly list: Creature[] = [];
  readonly world: IBlockReader;
  readonly physics: IPhysics;
  readonly rng: Rng;
  night = false;
  prey = false;
  private owner: IPlayer | null = null;
  private readonly spawner: Spawner;
  private nextId = 1;
  private spawnIn = 0;
  private passiveIn = 0;
  private hostileIn = HOSTILE_EVERY;
  private settled = false;

  constructor(private readonly d: CreatureDeps) {
    this.world = d.world;
    this.physics = d.physics;
    this.rng = mulberry32(d.world.seed ^ 0x3c6ef372);
    this.spawner = new Spawner(d.world, this.rng, (x, y, z) =>
      this.isHaven(x, y, z) || d.landmarks.near(B.HEARTH, x, y, z, HEARTH_GLOW));
  }

  attach(player: IPlayer): void {
    this.owner = player;
  }

  get player(): IPlayer {
    if (!this.owner) throw new Error('Bića nemaju povezanog igrača.');
    return this.owner;
  }

  isHaven(x: number, y: number, z: number): boolean {
    return this.d.beacons.isProtected(x, z) || this.d.landmarks.near(B.LANTERN, x, y, z, LANTERN_HAVEN);
  }

  strike(damage: number): void {
    this.d.vitals.damage(damage, 'creature');
  }

  announceAttack(c: Creature): void {
    this.announce('creature:attack', c);
  }

  update(frame: number): void {
    if (!this.owner) return;
    const dt = Math.min(frame, MAX_STEP);
    const p = this.owner.body.pos;
    this.night = this.d.clock.isNight;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnIn = SPAWN_TICK;
      this.populate(p);
    }
    this.prey = this.d.mode === 'survival' && !this.d.vitals.dead && !this.isHaven(p.x, p.y + 1, p.z);
    for (const c of this.list) {
      c.age += dt;
      c.hurtAge += dt;
      c.voiceIn -= dt;
      if (c.voiceIn <= 0) {
        c.voiceIn = 8 + this.rng() * 14;
        this.announce('creature:voice', c);
      }
      c.thinkIn -= dt;
      if (c.thinkIn <= 0) {
        think(c, this);
        if (this.isLost(c, p)) c.gone = true;
      }
      if (!c.gone) act(c, this, dt);
    }
    this.sweep();
  }

  raycast(origin: Vec3, dir: Vec3, maxDistance: number): { creature: CreatureState; distance: number } | null {
    let best: Creature | null = null;
    let distance = maxDistance;
    for (const c of this.list) {
      if (c.gone) continue;
      const d = rayToBody(c, origin, dir);
      if (d > distance) continue;
      distance = d;
      best = c;
    }
    return best && { creature: best, distance };
  }

  hit(id: number, damage: number, dir: Vec3): void {
    const c = this.list.find((x) => x.id === id);
    if (!c || c.gone || !(damage > 0)) return;
    const shelled = c.kind === 'mahovnjak' && c.alarm > 0;
    c.health = Math.max(0, c.health - damage * (shelled ? SHELL_FACTOR : 1));
    c.hurtAge = 0;
    if (c.health === 0) {
      c.gone = true;
      this.announce('creature:died', c);
      this.dropLoot(c);
      this.sweep();
      return;
    }
    this.announce('creature:hurt', c);
    if (!shelled) {
      const len = Math.hypot(dir.x, dir.z) || 1;
      c.body.vel.x = (dir.x / len) * 5;
      c.body.vel.z = (dir.z / len) * 5;
      if (c.species.hover === 0) c.body.vel.y = 4;
      c.stagger = 0.25;
    }
    // Pravodoban udarac prekida pripremu napada.
    c.stance = 'walk';
    c.cooldown = Math.max(c.cooldown, 0.8);
    c.thinkIn = Math.min(c.thinkIn, 0.25);
    if (c.hostile) {
      c.attack = 0;
    } else {
      c.alarm = 5;
      c.planFor = 0;
    }
  }

  private populate(near: Vec3): void {
    let passive = 0;
    // Špiljska bića broje se zasebno, inače bi danju zauzela mjesta noćnima pa bi noć bila bezopasna.
    let nocturnal = 0;
    let cave = 0;
    for (const c of this.list) {
      if (!c.hostile) passive++;
      else if (c.fromCave) cave++;
      else nocturnal++;
    }
    this.passiveIn -= SPAWN_TICK;
    if (passive >= MAX_PASSIVE) this.settled = true;
    else if ((!this.settled || this.passiveIn <= 0) && this.spawn(() => this.spawner.passive(near))) {
      this.passiveIn = PASSIVE_REFILL;
    }
    this.hostileIn -= SPAWN_TICK;
    if (this.hostileIn > 0) return;
    const spawned = (this.night && nocturnal < hostileCap(this.d.clock.day) && this.spawn(() => this.spawner.nocturnal(near)))
      || (cave < MAX_CAVE && this.spawn(() => this.spawner.cave(near), true));
    if (spawned) this.hostileIn = HOSTILE_EVERY;
  }

  private spawn(find: () => SpawnSite | null, fromCave = false): boolean {
    for (let i = 0; i < SPAWN_TRIES; i++) {
      const site = find();
      if (!site) continue;
      this.create(site.kind, site.pos, fromCave);
      return true;
    }
    return false;
  }

  private create(kind: CreatureKind, pos: Vec3, fromCave = false): void {
    this.list.push(new Creature(this.nextId++, SPECIES[kind], pos, this.rng() * Math.PI * 2, this.rng(), fromCave));
  }

  private isLost(c: Creature, p: Vec3): boolean {
    const { x, y, z } = c.body.pos;
    const away = Math.hypot(x - p.x, z - p.z);
    // Bića zapela iza prepreke inače bi cijelu noć držala mjesta i noć bi bila bezopasna.
    const stranded = c.hostile && !c.fromCave && away > STRANDED_DISTANCE
      && c.age > STRANDED_AFTER && c.unseenFor > STRANDED_AFTER;
    return stranded || y < VOID_Y || away > FORGET_DISTANCE || !this.d.world.isLoaded(x, z);
  }

  private dropLoot(c: Creature): void {
    for (const d of c.species.drops) {
      if (this.rng() >= d.chance) continue;
      this.d.inventory.add(d.item, d.min + Math.floor(this.rng() * (d.max - d.min + 1)));
    }
  }

  private announce(event: 'creature:hurt' | 'creature:died' | 'creature:attack' | 'creature:voice', c: Creature): void {
    const { x, y, z } = c.body.pos;
    this.d.bus.emit(event, { id: c.id, kind: c.kind, x, y, z });
  }

  private sweep(): void {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.gone) this.list.splice(i, 1);
  }
}

/** Udaljenost do blago proširenog okvira bića; Infinity za promašaj. */
function rayToBody(c: Creature, o: Vec3, dir: Vec3): number {
  const { pos, width, height } = c.body;
  const r = width / 2 + AIM_MARGIN;
  let near = 0;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    const from = axis === 0 ? o.x : axis === 1 ? o.y : o.z;
    const step = axis === 0 ? dir.x : axis === 1 ? dir.y : dir.z;
    const min = axis === 0 ? pos.x - r : axis === 1 ? pos.y - AIM_MARGIN : pos.z - r;
    const max = axis === 0 ? pos.x + r : axis === 1 ? pos.y + height + AIM_MARGIN : pos.z + r;
    if (Math.abs(step) < 1e-9) {
      if (from < min || from > max) return Infinity;
      continue;
    }
    const a = (min - from) / step;
    const b = (max - from) / step;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : Infinity;
}

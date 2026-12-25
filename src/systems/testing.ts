/** Mali lažni svijet, fizika i igrač za testove ovoga modula. */
import {
  B, BLOCKS_CREATURES, CHUNK_HEIGHT, CHUNK_VOLUME, EventBus, IS_SOLID, blockIndex, chunkKey, inHeight,
  toChunk, toLocal,
  type BiomeId, type BlockId, type Body, type EventName, type GameEvents, type GameMode, type IBlockReader, type IChunk,
  type IPhysics, type IPlayer, type ISystems, type IWorld, type SystemsSave, type Vec3,
} from '../shared';
import { createSystems } from './index';

export const GROUND = 20;

export class FakeWorld implements IWorld {
  readonly seed = 7;
  readonly chunks = new Map<string, { cx: number; cz: number; blocks: Uint8Array }>();
  sites: Vec3[] = [];
  spawn: Vec3 = { x: 0.5, y: GROUND + 1, z: 0.5 };
  edits = 0;

  constructor(readonly bus: EventBus) {}

  /** Ravni otok polumjera chunkova oko ishodišta: 4 sloja kamena i površina na GROUND. */
  island(radius: number, surface: BlockId = B.MOSS_TEAL): this {
    for (let cx = -radius; cx < radius; cx++) for (let cz = -radius; cz < radius; cz++) this.flat(cx, cz, surface);
    return this;
  }

  flat(cx: number, cz: number, surface: BlockId): void {
    const blocks = new Uint8Array(CHUNK_VOLUME);
    for (let y = GROUND - 4; y <= GROUND; y++) {
      blocks.fill(y === GROUND ? surface : B.STORMSTONE, blockIndex(0, y, 0), blockIndex(0, y + 1, 0));
    }
    this.chunks.set(chunkKey(cx, cz), { cx, cz, blocks });
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (!inHeight(y)) return B.AIR;
    return this.chunks.get(chunkKey(toChunk(x), toChunk(z)))?.blocks[blockIndex(toLocal(x), y, toLocal(z))] ?? B.AIR;
  }
  isLoaded(x: number, z: number): boolean {
    return this.chunks.has(chunkKey(toChunk(x), toChunk(z)));
  }
  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    const chunk = this.chunks.get(chunkKey(toChunk(x), toChunk(z)));
    if (!chunk || !inHeight(y)) return false;
    const i = blockIndex(toLocal(x), y, toLocal(z));
    const prev = chunk.blocks[i]!;
    chunk.blocks[i] = id;
    this.edits++;
    this.bus.emit('block:changed', { x, y, z, prev, next: id });
    return true;
  }
  fill(a: readonly [number, number, number], b: readonly [number, number, number], id: BlockId): void {
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) this.setBlock(x, y, z, id);
  }
  count(id: BlockId): number {
    let n = 0;
    for (const c of this.chunks.values()) for (const b of c.blocks) if (b === id) n++;
    return n;
  }
  getChunk(cx: number, cz: number): IChunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }
  unload(cx: number, cz: number): Uint8Array {
    const { blocks } = this.chunks.get(chunkKey(cx, cz))!;
    this.chunks.delete(chunkKey(cx, cz));
    this.bus.emit('chunk:unloaded', { cx, cz });
    return blocks;
  }
  load(cx: number, cz: number, blocks: Uint8Array): void {
    this.chunks.set(chunkKey(cx, cz), { cx, cz, blocks });
    this.bus.emit('chunk:loaded', { cx, cz });
  }
  biomeAt(x: number): BiomeId {
    return x < 0 ? 1 : 0;
  }
  surfaceY(x: number, z: number): number {
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) if (IS_SOLID[this.getBlock(x, y, z)]) return y;
    return -1;
  }
  findSpawn(): Vec3 {
    return { ...this.spawn };
  }
  beaconSites(x: number, z: number, radius: number): Vec3[] {
    return this.sites.filter((s) => Math.hypot(s.x - x, s.z - z) <= radius);
  }
  update(): void {}
  setViewDistance(): void {}
  async whenReady(): Promise<void> {}
  async flush(): Promise<void> {}
  dispose(): void {}
}

function collides(world: IBlockReader, b: Body, table: Uint8Array): boolean {
  const r = b.width / 2 - 1e-6;
  for (let x = Math.floor(b.pos.x - r); x <= Math.floor(b.pos.x + r); x++)
    for (let y = Math.floor(b.pos.y + 1e-6); y <= Math.floor(b.pos.y + b.height - 1e-6); y++)
      for (let z = Math.floor(b.pos.z - r); z <= Math.floor(b.pos.z + r); z++)
        if (!world.isLoaded(x, z) || table[world.getBlock(x, y, z)]) return true;
  return false;
}

/** Pomak u malim koracima po osi; na sudaru ostaje uz prepreku s točnošću od centimetra. */
export const fakePhysics: IPhysics = {
  moveBody(world, body, dt, opts) {
    const table = opts?.creature ? BLOCKS_CREATURES : IS_SOLID;
    const slide = (axis: 'x' | 'y' | 'z'): boolean => {
      let left = body.vel[axis] * dt;
      while (left !== 0) {
        const step = Math.abs(left) > 0.02 ? Math.sign(left) * 0.02 : left;
        const before = body.pos[axis];
        body.pos[axis] += step;
        if (collides(world, body, table)) {
          body.pos[axis] = axis === 'y' && step < 0 ? Math.round(before) : before;
          body.vel[axis] = 0;
          return true;
        }
        left -= step;
      }
      return false;
    };
    const falling = body.vel.y <= 0;
    const hitX = slide('x');
    const hitZ = slide('z');
    const hitY = slide('y');
    body.onGround = hitY && falling;
    const at = (h: number): BlockId => world.getBlock(Math.floor(body.pos.x), Math.floor(body.pos.y + h), Math.floor(body.pos.z));
    body.inWater = at(0.2) === B.WATER;
    body.submerged = at(body.height * 0.9) === B.WATER;
    return { hitX, hitY, hitZ };
  },
  raycast: () => null,
  overlapsBlock: () => false,
};

export class FakePlayer implements IPlayer {
  readonly body: Body = {
    pos: { x: 0.5, y: GROUND + 1, z: 0.5 }, vel: { x: 0, y: 0, z: 0 },
    width: 0.6, height: 1.75, onGround: true, inWater: false, submerged: false,
  };
  readonly eye: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  flying = false;
  sprinting = false;
  target = null;
  breakProgress = 0;
  swing = 0;
  frozen = false;
  teleport(p: Vec3): void {
    Object.assign(this.body.pos, p);
  }
  serialize(): { pos: Vec3; yaw: number; pitch: number; flying: boolean } {
    return { pos: { ...this.body.pos }, yaw: 0, pitch: 0, flying: false };
  }
  update(): void {}
  restore(): void {}
  dispose(): void {}
}

export interface Rig {
  bus: EventBus;
  world: FakeWorld;
  player: FakePlayer;
  sys: ISystems;
  /** Pokreće sustave zadani broj sekundi po 30 okvira. */
  run(seconds: number, each?: () => void): void;
}

export function makeRig(o: { mode?: GameMode; saved?: SystemsSave | null; build?: (w: FakeWorld) => void } = {}): Rig {
  const bus = new EventBus();
  const world = new FakeWorld(bus);
  if (o.build) o.build(world);
  else world.island(4);
  const sys = createSystems({ world, bus, physics: fakePhysics, mode: o.mode ?? 'survival', saved: o.saved ?? null });
  const player = new FakePlayer();
  sys.attachPlayer(player);
  return {
    bus, world, player, sys,
    run(seconds, each) {
      for (let i = Math.round(seconds * 30); i > 0; i--) {
        sys.update(1 / 30);
        each?.();
      }
    },
  };
}

/** Bilježi sve pojave događaja. */
export function record<K extends EventName>(bus: EventBus, name: K): GameEvents[K][] {
  const log: GameEvents[K][] = [];
  bus.on(name, (e) => log.push(e));
  return log;
}

export const emptySave = (patch: Partial<SystemsSave> = {}): SystemsSave => ({
  time: 0.1, day: 1, health: 100, food: 100, selected: 0, slots: [], spawn: null, litBeacons: [], ...patch,
});

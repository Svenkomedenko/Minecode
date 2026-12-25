import {
  B, CHUNK_HEIGHT, EventBus, INVENTORY_SIZE, PLAYER_HEIGHT, PLAYER_WIDTH, itemDef, toChunk,
  type BlockId, type Body, type CreatureState, type EventName, type GameEvents, type ICreatures, type IInventory,
  type InputFrame, type ItemStack, type IWorld, type Vec3,
} from '../shared';

/** Mali svijet u memoriji za testove igrača; chunkovi u unloaded ponašaju se kao neučitani. */
export class TestWorld implements IWorld {
  readonly seed = 7;
  readonly unloaded = new Set<string>();
  private readonly blocks = new Map<string, BlockId>();

  /** Ispunjava kvadar, granice uključene. */
  fill(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, id: BlockId): this {
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.blocks.set(`${x},${y},${z}`, id);
    return this;
  }

  put(x: number, y: number, z: number, id: BlockId): this {
    return this.fill(x, x, y, y, z, z, id);
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) throw new Error('koordinate moraju biti cijele');
    return this.isLoaded(x, z) ? (this.blocks.get(`${x},${y},${z}`) ?? B.AIR) : B.AIR;
  }

  isLoaded(x: number, z: number): boolean {
    return !this.unloaded.has(`${toChunk(x)},${toChunk(z)}`);
  }

  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    if (!this.isLoaded(x, z) || y < 0 || y >= CHUNK_HEIGHT) return false;
    this.put(x, y, z, id);
    return true;
  }

  getChunk(): undefined {
    return undefined;
  }
  biomeAt(): 0 {
    return 0;
  }
  surfaceY(): number {
    return -1;
  }
  update(): void {}
  setViewDistance(): void {}
  findSpawn(): Vec3 {
    return { x: 0, y: 0, z: 0 };
  }
  beaconSites(): Vec3[] {
    return [];
  }
  whenReady(): Promise<void> {
    return Promise.resolve();
  }
  flush(): Promise<void> {
    return Promise.resolve();
  }
  dispose(): void {}
}

export function makeBody(x: number, y: number, z: number, width = PLAYER_WIDTH, height = PLAYER_HEIGHT): Body {
  return {
    pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, width, height, onGround: false, inWater: false, submerged: false,
  };
}

export class TestInventory implements IInventory {
  readonly slots: (ItemStack | null)[] = Array.from({ length: INVENTORY_SIZE }, () => null);
  selected = 0;
  worn = 0;

  held(): ItemStack | null {
    return this.slots[this.selected] ?? null;
  }
  select(slot: number): void {
    this.selected = slot;
  }
  add(item: number, count: number): number {
    const max = itemDef(item).maxStack;
    for (let i = 0; i < this.slots.length && count > 0; i++) {
      const s = this.slots[i];
      if (s && s.item !== item) continue;
      const n = Math.min(count, max - (s?.count ?? 0));
      this.slots[i] = { item, count: (s?.count ?? 0) + n };
      count -= n;
    }
    return count;
  }
  count(item: number): number {
    return this.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
  }
  remove(): boolean {
    return false;
  }
  removeAt(slot: number, count: number): boolean {
    const s = this.slots[slot];
    if (!s || s.count < count) return false;
    s.count -= count;
    if (s.count === 0) this.slots[slot] = null;
    return true;
  }
  move(): void {}
  split(): void {}
  setSlot(slot: number, stack: ItemStack | null): void {
    this.slots[slot] = stack;
  }
  wearHeld(amount: number): void {
    this.worn += amount;
  }
  sort(): void {}
}

/** Bića kao okviri; zraka se provjerava gustim uzorkovanjem. */
export class TestCreatures implements ICreatures {
  readonly list: CreatureState[] = [];
  readonly hits: { id: number; damage: number }[] = [];

  spawn(x: number, y: number, z: number): CreatureState {
    const c: CreatureState = {
      id: this.list.length + 1, kind: 'pahuljar', body: makeBody(x, y, z, 0.8, 1), yaw: 0,
      health: 50, maxHealth: 50, hostile: false, hurtAge: 99, attack: 0, age: 0,
    };
    this.list.push(c);
    return c;
  }
  raycast(o: Vec3, d: Vec3, max: number): { creature: CreatureState; distance: number } | null {
    for (let t = 0; t <= max; t += 0.01)
      for (const c of this.list) {
        const { pos, width, height } = c.body;
        const y = o.y + d.y * t;
        if (Math.abs(o.x + d.x * t - pos.x) < width / 2 && Math.abs(o.z + d.z * t - pos.z) < width / 2 && y > pos.y && y < pos.y + height)
          return { creature: c, distance: t };
      }
    return null;
  }
  hit(id: number, damage: number): void {
    this.hits.push({ id, damage });
  }
}

export const input = (patch: Partial<InputFrame> = {}): InputFrame => ({
  moveX: 0, moveZ: 0, lookX: 0, lookY: 0, jump: false, sprint: false, descend: false, primary: false,
  secondary: false, toggleFly: false, openInventory: false, pause: false, hotbarSelect: null, hotbarStep: 0, ...patch,
});

/** Bilježi sve navedene događaje redom kojim stižu. */
export function record<K extends EventName>(bus: EventBus, name: K): GameEvents[K][] {
  const out: GameEvents[K][] = [];
  bus.on(name, (e) => out.push(e));
  return out;
}

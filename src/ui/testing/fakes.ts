/** Jednostavni zamjenski moduli za testove sučelja; ne ulaze u izgradnju igre. */
import {
  B, HOTBAR_SIZE, I, INVENTORY_SIZE, defaultSettings, itemDef, mergeSettings, type GameMode, type HudFrame, type ICrafting, type IEventBus,
  type IGameApi, type IInventory, type ISystems, type ItemStack, type Recipe, type Settings, type Station, type Vec3, type WorldMeta,
} from '../../shared';

export const RECIPES: Recipe[] = [
  { id: 'planks', output: { item: B.PLANKS, count: 4 }, inputs: [{ item: B.TRUNK_WIND, count: 1 }], station: null, category: 'building' },
  { id: 'handle', output: { item: I.HANDLE, count: 2 }, inputs: [{ item: B.PLANKS, count: 1 }, { item: I.FIBER, count: 2 }], station: null, category: 'materials' },
  { id: 'workstump', output: { item: B.WORKSTUMP, count: 1 }, inputs: [{ item: B.PLANKS, count: 6 }], station: null, category: 'building' },
  { id: 'pick_wood', output: { item: I.PICK_WOOD, count: 1 }, inputs: [{ item: B.PLANKS, count: 3 }, { item: I.HANDLE, count: 1 }], station: 'workstump', category: 'tools' },
  { id: 'spear_stone', output: { item: I.SPEAR_STONE, count: 1 }, inputs: [{ item: B.STORMSTONE, count: 2 }, { item: I.HANDLE, count: 1 }], station: 'workstump', category: 'tools' },
  { id: 'stew', output: { item: I.STEW, count: 1 }, inputs: [{ item: I.TUBER, count: 2 }, { item: I.BERRIES, count: 3 }, { item: I.EMBER, count: 1 }], station: 'hearth', category: 'food' },
  { id: 'beacon_core', output: { item: I.BEACON_CORE, count: 1 }, inputs: [{ item: I.THUNDER_BAR, count: 4 }, { item: I.SPARK, count: 3 }, { item: B.SKYGLASS, count: 2 }], station: 'hearth', category: 'materials' },
];

export class FakeInventory implements IInventory {
  readonly slots: (ItemStack | null)[] = Array.from({ length: INVENTORY_SIZE }, () => null);
  selected = 0;

  constructor(private readonly bus: IEventBus) {}

  private changed(): void {
    this.bus.emit('inventory:changed', {});
  }

  held(): ItemStack | null {
    return this.slots[this.selected] ?? null;
  }

  select(slot: number): void {
    this.selected = slot;
    this.bus.emit('inventory:selected', { slot });
  }

  add(item: number, count: number): number {
    const i = this.slots.findIndex((s) => s === null || (s.item === item && s.count < itemDef(item).maxStack));
    if (i < 0) return count;
    this.slots[i] = { item, count: (this.slots[i]?.count ?? 0) + count };
    this.changed();
    return 0;
  }

  count(item: number): number {
    return this.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
  }

  remove(item: number, count: number): boolean {
    if (this.count(item) < count) return false;
    let left = count;
    this.slots.forEach((s, i) => {
      if (s?.item !== item || left === 0) return;
      const taken = Math.min(left, s.count);
      left -= taken;
      this.slots[i] = s.count > taken ? { ...s, count: s.count - taken } : null;
    });
    this.changed();
    return true;
  }

  removeAt(slot: number, count: number): boolean {
    const s = this.slots[slot];
    if (!s || s.count < count) return false;
    this.setSlot(slot, s.count > count ? { ...s, count: s.count - count } : null);
    return true;
  }

  move(from: number, to: number): void {
    [this.slots[from], this.slots[to]] = [this.slots[to] ?? null, this.slots[from] ?? null];
    this.changed();
  }

  split(slot: number): void {
    const s = this.slots[slot];
    const free = this.slots.indexOf(null);
    if (!s || s.count < 2 || free < 0) return;
    const half = Math.floor(s.count / 2);
    this.slots[slot] = { ...s, count: s.count - half };
    this.slots[free] = { ...s, count: half };
    this.changed();
  }

  setSlot(slot: number, stack: ItemStack | null): void {
    this.slots[slot] = stack;
    this.changed();
  }

  wearHeld(): void {
    this.changed();
  }

  sort(): void {
    const rest = this.slots.slice(HOTBAR_SIZE).filter((s) => s !== null).sort((a, b) => a.item - b.item);
    for (let i = HOTBAR_SIZE; i < INVENTORY_SIZE; i++) this.slots[i] = rest[i - HOTBAR_SIZE] ?? null;
    this.changed();
  }
}

export interface FakeSystems extends ISystems {
  readonly inventory: FakeInventory;
  readonly vitals: { health: number; food: number; air: number; dead: boolean; damage(): void; heal(): void };
  readonly clock: { time: number; day: number; isNight: boolean };
  readonly beacons: { lit: Vec3[]; target: Vec3 | null; isProtected(): boolean; nearestUnlit(): Vec3 | null };
  readonly stations: Set<Station>;
}

export function fakeSystems(bus: IEventBus): FakeSystems {
  const inventory = new FakeInventory(bus);
  const stations = new Set<Station>();
  const crafting: ICrafting = {
    recipes: RECIPES,
    nearbyStations: () => stations,
    canCraft: (r) => (r.station === null || stations.has(r.station)) && r.inputs.every((i) => inventory.count(i.item) >= i.count),
    craft(r) {
      if (!crafting.canCraft(r)) return false;
      for (const i of r.inputs) inventory.remove(i.item, i.count);
      inventory.add(r.output.item, r.output.count);
      bus.emit('craft:done', { recipe: r.id, item: r.output.item, count: r.output.count });
      return true;
    },
  };
  return {
    inventory, crafting, stations,
    vitals: { health: 82, food: 61, air: 1, dead: false, damage: () => undefined, heal: () => undefined },
    clock: { time: 0.2, day: 3, isNight: false },
    beacons: {
      lit: [], target: { x: 60, y: 30, z: -80 }, isProtected: () => false,
      nearestUnlit() {
        return this.target;
      },
    },
    creatures: { list: [], raycast: () => null, hit: () => undefined },
    attachPlayer: () => undefined,
    update: () => undefined,
    respawn: () => undefined,
    serialize: () => ({ time: 0, day: 1, health: 100, food: 100, selected: 0, slots: [], spawn: null, litBeacons: [] }),
    dispose: () => undefined,
  };
}

export const fakeWorld = (id: string, patch: Partial<WorldMeta> = {}): WorldMeta => ({
  id, name: `Svijet ${id}`, seed: 1, mode: 'survival', createdAt: 0, playedAt: 0, playTime: 0, beaconsLit: 0, day: 1, ...patch,
});

/** Igra bez svijeta: bilježi pozive, a pogreške se uključuju poljem fail. */
export class FakeApi implements IGameApi {
  worlds: WorldMeta[] = [];
  settings: Settings = defaultSettings(false);
  readonly calls: string[] = [];
  fail: Error | null = null;
  onStart: (mode: GameMode, meta: WorldMeta) => void = () => undefined;
  onLeave: () => void = () => undefined;
  onRespawn: () => void = () => undefined;

  private async run(call: string): Promise<void> {
    this.calls.push(call);
    await Promise.resolve();
    if (this.fail) throw this.fail;
  }

  async listWorlds(): Promise<WorldMeta[]> {
    await this.run('list');
    return [...this.worlds];
  }

  async createWorld(o: { name: string; seedText: string; mode: GameMode }): Promise<void> {
    await this.run(`create:${o.name}:${o.seedText}:${o.mode}`);
    const meta = fakeWorld('novi', { name: o.name, mode: o.mode });
    this.worlds.push(meta);
    this.onStart(o.mode, meta);
  }

  async loadWorld(id: string): Promise<void> {
    await this.run(`load:${id}`);
    const meta = this.worlds.find((w) => w.id === id)!;
    this.onStart(meta.mode, meta);
  }

  async deleteWorld(id: string): Promise<void> {
    await this.run(`delete:${id}`);
    this.worlds = this.worlds.filter((w) => w.id !== id);
  }

  save(): Promise<void> {
    return this.run('save');
  }

  async quitToMenu(opts?: { discard: boolean }): Promise<void> {
    if (opts?.discard) this.calls.push('discard');
    else await this.run('quit');
    this.onLeave();
  }

  setPaused(paused: boolean): void {
    this.calls.push(`paused:${paused}`);
  }

  respawn(): void {
    this.calls.push('respawn');
    this.onRespawn();
  }

  getSettings(): Settings {
    return this.settings;
  }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = mergeSettings(this.settings, patch);
  }
}

export const hudFrame = (patch: Partial<HudFrame> = {}): HudFrame => ({
  fps: 60, pos: { x: 0, y: 30, z: 0 }, yaw: 0, biome: 0, air: 1, submerged: false, targetName: null,
  stats: { drawCalls: 40, triangles: 90_000, chunksMeshed: 80, meshQueue: 0, geometries: 80, textures: 3 }, ...patch,
});

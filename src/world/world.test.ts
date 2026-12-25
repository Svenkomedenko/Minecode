import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  B, blockIndex, chunkKey, EventBus, toChunk, toLocal, type ISaveStore, type IWorld, type SaveState, type WorldMeta,
} from '../shared';
import { generateChunk } from './generate';
import { CorruptChunkError } from './store';
import { createWorld } from './world';

type Saved = { cx: number; cz: number; blocks: Uint8Array }[];

/** Spremište u memoriji s ručnim zadržavanjem zapisa, za provjeru utrka. */
class MemoryStore {
  readonly chunks = new Map<string, Uint8Array>();
  readonly loads: string[] = [];
  /** Broj chunkova u svakom zapisu. */
  readonly written: number[] = [];
  state: SaveState | null = null;
  corrupt = false;
  failSaves = false;
  failLoads = 0;
  private gate: Promise<void> | null = null;
  private openGate: () => void = () => undefined;

  hold(): void {
    this.gate = new Promise((r) => (this.openGate = r));
  }
  release(): void {
    this.gate = null;
    this.openGate();
  }
  async loadChunk(_id: string, cx: number, cz: number): Promise<Uint8Array | null> {
    this.loads.push(chunkKey(cx, cz));
    if (this.corrupt) throw new CorruptChunkError(cx, cz);
    if (this.failLoads > 0) {
      this.failLoads--;
      throw new Error('Čitanje nije uspjelo');
    }
    return this.chunks.get(chunkKey(cx, cz))?.slice() ?? null;
  }
  async saveGame(state: SaveState, list: Saved): Promise<void> {
    this.written.push(list.length);
    if (this.gate) await this.gate;
    if (this.failSaves) throw new Error('nema dovoljno prostora');
    this.state = state;
    for (const c of list) this.chunks.set(chunkKey(c.cx, c.cz), c.blocks.slice());
  }
  asStore(): ISaveStore {
    const no = async (): Promise<never> => {
      throw new Error('Svijet ne smije koristiti ovu metodu.');
    };
    return {
      listWorlds: no, deleteWorld: no, loadState: no, close: () => undefined,
      loadChunk: (id, cx, cz) => this.loadChunk(id, cx, cz),
      saveGame: (_meta, state, c) => this.saveGame(state, c),
    };
  }
}

const STATE: SaveState = {
  version: 1,
  player: { pos: { x: 0, y: 40, z: 0 }, yaw: 0, pitch: 0, flying: false },
  systems: { time: 0, day: 1, health: 100, food: 100, selected: 0, slots: [], spawn: null, litBeacons: [] },
};
const capture = (): { meta: WorldMeta; state: SaveState } => ({
  meta: { id: 'w', name: 'w', seed: SEED, mode: 'survival', createdAt: 0, playedAt: 0, playTime: 0, beaconsLit: 0, day: 1 },
  state: STATE,
});
const SEED = 42;
const FAR = 4000;
let bus: EventBus;
let store: MemoryStore;
let world: IWorld;
const open = (view = 2): IWorld => createWorld({ seed: SEED, worldId: 'w', store: store.asStore(), bus, viewDistance: view });
const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Vrti okvire dok uvjet ne bude ispunjen. */
async function frames(x: number, z: number, until: () => boolean): Promise<void> {
  for (let i = 0; i < 3000; i++) {
    world.update(x, z);
    if (until()) return;
    await tick();
  }
  throw new Error('Uvjet nije ispunjen na vrijeme');
}

beforeEach(() => {
  bus = new EventBus();
  store = new MemoryStore();
  world = open();
});
afterEach(() => {
  world.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('učitavanje', () => {
  it('učitava najbliže prvo i daje svih osam susjeda unutar vidljivosti', async () => {
    const order: number[] = [];
    bus.on('chunk:loaded', ({ cx, cz }) => order.push(Math.hypot(cx, cz)));
    await frames(8, 8, () => world.getChunk(3, 0) !== undefined && world.getChunk(-3, 0) !== undefined && world.getChunk(1, 3) !== undefined);
    await frames(8, 8, () => order.length >= 37);
    expect(order[0]).toBe(0);
    expect(Math.max(...order.slice(0, 9))).toBeLessThan(3);
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.hypot(dx, dz) > 2) continue;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) expect(world.getChunk(dx + a, dz + b)).toBeDefined();
      }
  });

  it('primjenjuje ograničen broj chunkova po okviru', async () => {
    let n = 0;
    bus.on('chunk:loaded', () => n++);
    for (let i = 0; i < 40; i++) {
      const before = n;
      world.update(0, 0);
      expect(n - before).toBeLessThanOrEqual(3);
      await tick(2);
    }
    expect(n).toBeGreaterThan(20);
  });

  it('kretanje preko granice ne otpušta i ne učitava stalno iste chunkove', async () => {
    await world.whenReady(0, 0, 3);
    for (const x of [15, 17]) for (let i = 0; i < 60; i++) { world.update(x, 0); await tick(); }
    let changes = 0;
    bus.on('chunk:loaded', () => changes++);
    bus.on('chunk:unloaded', () => changes++);
    for (let i = 0; i < 40; i++) {
      world.update(i % 2 ? 15 : 17, 0);
      await tick();
    }
    expect(changes).toBe(0);
  });

  it('otpušta daleke chunkove i javlja to', async () => {
    await world.whenReady(0, 0, 1);
    const gone: string[] = [];
    bus.on('chunk:unloaded', ({ cx, cz }) => gone.push(chunkKey(cx, cz)));
    world.update(FAR, 0);
    expect(gone).toContain('0,0');
    expect(world.isLoaded(0, 0)).toBe(false);
    expect(world.getBlock(0, 30, 0)).toBe(B.AIR);
  });

  it('čitanje blokova odgovara generatoru i na negativnim koordinatama', async () => {
    await world.whenReady(0, 0, 1);
    for (const [x, z] of [[-1, -1], [-16, 5], [15, 16], [0, 0]] as const) {
      const c = generateChunk(SEED, toChunk(x), toChunk(z));
      let top = -1;
      for (let y = 0; y < 64; y++) {
        const id = c[blockIndex(toLocal(x), y, toLocal(z))]!;
        expect(world.getBlock(x, y, z)).toBe(id);
        if (id !== B.AIR && id < B.CLOUDBERRY && id !== B.WATER) top = y;
      }
      expect(world.surfaceY(x, z)).toBe(top);
    }
    expect(world.getBlock(0, -1, 0)).toBe(B.AIR);
    expect(world.getBlock(0, 64, 0)).toBe(B.AIR);
    expect(world.surfaceY(FAR, 0)).toBe(-1);
  });

  it('početna točka je u učitanom svijetu čvrsta, a svjetionik na javljenom mjestu', async () => {
    const s = world.findSpawn();
    await world.whenReady(s.x, s.z, 3);
    expect(world.surfaceY(Math.floor(s.x), Math.floor(s.z))).toBe(s.y - 1);
    const site = world.beaconSites(s.x, s.z, 45)[0]!;
    await world.whenReady(site.x, site.z, 1);
    expect(world.getBlock(site.x, site.y, site.z)).toBe(B.BEACON_OFF);
  });

  it('promjena vidljivosti dopunjava i smanjuje svijet', async () => {
    await world.whenReady(0, 0, 3);
    world.setViewDistance(4);
    await frames(0, 0, () => world.getChunk(5, 0) !== undefined && world.getChunk(0, -5) !== undefined);
    world.setViewDistance(1);
    expect(world.getChunk(5, 0)).toBeUndefined();
    expect(world.getChunk(1, 1)).toBeDefined();
  });
});

describe('izmjene i spremanje', () => {
  it('setBlock javlja promjenu i odbija neučitano i nevaljano', async () => {
    await world.whenReady(0, 0, 0);
    const seen: unknown[] = [];
    bus.on('block:changed', (e) => seen.push(e));
    expect(world.setBlock(3, 60, 4, B.PLANKS)).toBe(true);
    expect(world.setBlock(3, 60, 4, B.PLANKS)).toBe(true);
    expect(world.setBlock(3, 64, 4, B.PLANKS)).toBe(false);
    expect(world.setBlock(FAR, 60, 4, B.PLANKS)).toBe(false);
    expect(seen).toEqual([{ x: 3, y: 60, z: 4, prev: B.AIR, next: B.PLANKS }]);
  });

  it('flush zapisuje samo izmijenjeno, a novi svijet to učita', async () => {
    await world.whenReady(0, 0, 1);
    world.setBlock(-3, 60, 4, B.PLANKS);
    await world.flush(capture);
    await world.flush(capture);
    expect([...store.chunks.keys()]).toEqual(['-1,0']);
    expect(store.written).toEqual([1, 0]);
    world.dispose();
    world = open();
    await world.whenReady(0, 0, 1);
    expect(world.getBlock(-3, 60, 4)).toBe(B.PLANKS);
  });

  it('flush neposredno prije dispose bez čekanja ne gubi izmjene', async () => {
    await world.whenReady(0, 0, 0);
    world.setBlock(1, 60, 1, B.PLANKS);
    const done = world.flush(capture);
    world.dispose();
    await done;
    expect(store.chunks.get('0,0')![blockIndex(1, 60, 1)]).toBe(B.PLANKS);
  });

  it('povratak prije završetka zapisa vraća izmjene iz memorije', async () => {
    await world.whenReady(0, 0, 0);
    world.setBlock(1, 60, 1, B.PLANKS);
    store.hold();
    const saving = world.flush(capture);
    world.update(FAR, 0);
    expect(world.isLoaded(0, 0)).toBe(false);
    await frames(0, 0, () => world.isLoaded(0, 0));
    expect(store.chunks.size).toBe(0);
    expect(world.getBlock(1, 60, 1)).toBe(B.PLANKS);
    // Nova izmjena tijekom starog zapisa ne smije se smatrati spremljenom.
    world.setBlock(2, 60, 1, B.LANTERN);
    store.release();
    await saving;
    await world.flush(capture);
    expect(store.chunks.get('0,0')![blockIndex(2, 60, 1)]).toBe(B.LANTERN);
    expect(store.chunks.get('0,0')![blockIndex(1, 60, 1)]).toBe(B.PLANKS);
  });

  it('povratak usred zapisa preživi i kad se zapis dovrši prije primjene', async () => {
    await world.whenReady(0, 0, 0);
    world.setBlock(1, 60, 1, B.PLANKS);
    store.hold();
    void world.flush(capture);
    world.update(FAR, 0);
    world.update(0, 0);
    store.release();
    await tick(20);
    await frames(0, 0, () => world.isLoaded(0, 0));
    expect(world.getBlock(1, 60, 1)).toBe(B.PLANKS);
  });

  it('neuspjelo spremanje odbija flush, ali izmjene ostaju i zapisuju se kasnije', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await world.whenReady(0, 0, 0);
    world.setBlock(1, 60, 1, B.PLANKS);
    store.failSaves = true;
    await expect(world.flush(capture)).rejects.toThrow('prostora');
    world.update(FAR, 0);
    await tick(5);
    store.failSaves = false;
    await world.flush(capture);
    expect(store.chunks.get('0,0')![blockIndex(1, 60, 1)]).toBe(B.PLANKS);
  });

  it('otpušteni chunk zapisuje se tek sa stanjem igre, da se predmeti ne umnože', async () => {
    await world.whenReady(0, 0, 0);
    world.setBlock(1, 60, 1, B.PLANKS);
    world.update(FAR, 0);
    await tick(5);
    expect(store.written).toEqual([]);
    await world.flush(capture);
    expect(store.written).toEqual([1]);
    expect(store.state).toBe(STATE);
  });

  it('trajno oštećen zapis obnavlja iz seeda i to javlja', async () => {
    const toasts: string[] = [];
    bus.on('ui:toast', (e) => toasts.push(e.text));
    store.corrupt = true;
    await world.whenReady(0, 0, 0);
    expect(world.getChunk(0, 0)!.blocks).toEqual(generateChunk(SEED, 0, 0));
    expect(toasts[0]).toContain('oštećen');
  });

  it('nakon pogreške čitanja ne podmeće generirani teren, nego pokušava ponovno', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const edited = generateChunk(SEED, 0, 0);
    edited[blockIndex(1, 60, 1)] = B.PLANKS;
    store.chunks.set('0,0', edited);
    store.failLoads = 1;
    const ready = world.whenReady(0, 0, 0);
    await tick(50);
    expect(world.isLoaded(0, 0)).toBe(false);
    await ready;
    expect(world.getBlock(1, 60, 1)).toBe(B.PLANKS);
  });
});

/** Zamjenski worker: odgovara tek kada test to zatraži. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  terminated = false;
  readonly inbox: { seed: number; cx: number; cz: number }[] = [];
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: { seed: number; cx: number; cz: number }): void {
    this.inbox.push(m);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(): void {
    for (const m of this.inbox.splice(0)) this.onmessage?.({ data: { cx: m.cx, cz: m.cz, blocks: generateChunk(m.seed, m.cx, m.cz) } });
  }
}

describe('Web Worker i gašenje', () => {
  beforeEach(() => {
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    world.dispose();
    world = open();
  });

  it('ograničava broj poslova u letu', async () => {
    for (let i = 0; i < 20; i++) {
      world.update(0, 0);
      await tick();
    }
    expect(FakeWorker.all[0]!.inbox).toHaveLength(8);
    expect(FakeWorker.all[0]!.inbox[0]).toEqual({ seed: SEED, cx: 0, cz: 0 });
  });

  it('dispose gasi worker, odbija čekanje i zanemaruje zakašnjele odgovore', async () => {
    let loaded = 0;
    bus.on('chunk:loaded', () => loaded++);
    const before = bus.count();
    const ready = world.whenReady(0, 0, 0);
    await tick();
    const w = FakeWorker.all[0]!;
    world.dispose();
    await expect(ready).rejects.toThrow('zatvoren');
    expect(w.terminated).toBe(true);
    w.answer();
    await tick();
    world.update(0, 0);
    expect(loaded).toBe(0);
    expect(world.setBlock(0, 1, 0, B.LOAM)).toBe(false);
    expect(bus.count()).toBe(before);
  });

  it('nakon kvara workera nastavlja u glavnoj niti', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ready = world.whenReady(0, 0, 1);
    await tick();
    FakeWorker.all[0]!.onerror?.({ message: 'kvar' });
    await ready;
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    expect(world.getChunk(1, 1)!.blocks).toEqual(generateChunk(SEED, 1, 1));
  });
});

import {
  CHUNK_HEIGHT, IS_SOLID, toChunk,
  type BiomeId, type BlockId, type IChunk, type IWorld, type Vec3, type WorldOptions,
} from '../shared';
import { Chunk, packKey } from './chunk';
import { terrainFor } from './generate';
import { createGenerator, type Generator } from './generator';
import { beaconY } from './ruins';
import { ChunkSaver, type Capture } from './saver';
import { CorruptChunkError } from './store';

const MAX_JOBS = 16;
const APPLY_PER_UPDATE = 8;
/** Chunkovi se otpuštaju tek ovoliko dalje od granice učitavanja. */
const KEEP_EXTRA = 2;
const RETRY_MS = 1000;
/** Nakon toliko neuspjeha javlja se pogreška onima koji čekaju, a pokušaji se nastavljaju. */
const FAILS_BEFORE_REPORT = 5;
/** Oznaka da sadržaj čeka u ChunkSaveru. */
const EMPTY = new Uint8Array(0);

interface Waiter {
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}

/** Je li pomak unutar kruga vidljivosti proširenog za prsten susjeda. */
function inRange(dx: number, dz: number, view: number): boolean {
  const ax = Math.max(0, Math.abs(dx) - 1);
  const az = Math.max(0, Math.abs(dz) - 1);
  return ax * ax + az * az <= (view + 0.5) * (view + 0.5);
}

/** Pomaci chunkova koje treba držati, od najbližeg prema najdaljem. */
function loadOrder(view: number): { readonly dx: number; readonly dz: number }[] {
  const out: { dx: number; dz: number }[] = [];
  for (let dx = -view - 2; dx <= view + 2; dx++)
    for (let dz = -view - 2; dz <= view + 2; dz++) if (inRange(dx, dz, view)) out.push({ dx, dz });
  return out.sort((a, b) => a.dx * a.dx + a.dz * a.dz - (b.dx * b.dx + b.dz * b.dz));
}

class World implements IWorld {
  readonly seed: number;
  private readonly chunks = new Map<number, Chunk>();
  private readonly generator: Generator;
  private readonly saver: ChunkSaver;
  private readonly jobs = new Set<number>();
  private readonly ready: Chunk[] = [];
  private readonly fails = new Map<number, number>();
  private readonly retries = new Set<ReturnType<typeof setTimeout>>();
  private waiters: Waiter[] = [];
  private view = 0;
  private order: readonly { readonly dx: number; readonly dz: number }[] = [];
  /** Dokle je pregledan popis `order` za trenutačno središte. */
  private cursor = 0;
  private centerX = NaN;
  private centerZ = NaN;
  private disposed = false;
  /** Zadnji korišteni chunk: uzastopna čitanja gotovo uvijek padaju u isti. */
  private last: Chunk | null = null;

  constructor(private readonly o: WorldOptions) {
    this.seed = o.seed;
    this.generator = createGenerator(o.seed);
    this.saver = new ChunkSaver(o.store);
    this.setViewDistance(o.viewDistance);
  }

  // -------------------------------------------------------------- Blokovi

  private chunkAt(cx: number, cz: number): Chunk | undefined {
    const l = this.last;
    if (l !== null && l.cx === cx && l.cz === cz) return l;
    const c = this.chunks.get(packKey(cx, cz));
    if (c !== undefined) this.last = c;
    return c;
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0 || y >= CHUNK_HEIGHT) return 0;
    const c = this.chunkAt(x >> 4, z >> 4);
    return c === undefined ? 0 : c.blocks[(x & 15) | ((z & 15) << 4) | (y << 8)]!;
  }

  isLoaded(x: number, z: number): boolean {
    return this.chunkAt(x >> 4, z >> 4) !== undefined;
  }

  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    if (y < 0 || y >= CHUNK_HEIGHT || this.disposed) return false;
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c) return false;
    const i = (x & 15) | ((z & 15) << 4) | (y << 8);
    const prev = c.blocks[i]!;
    if (prev === id) return true;
    c.blocks[i] = id;
    c.version++;
    this.o.bus.emit('block:changed', { x, y, z, prev, next: id });
    return true;
  }

  getChunk(cx: number, cz: number): IChunk | undefined {
    return this.chunkAt(cx, cz);
  }

  surfaceY(x: number, z: number): number {
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c) return -1;
    for (let i = (x & 15) | ((z & 15) << 4) | ((CHUNK_HEIGHT - 1) << 8); i >= 0; i -= 256)
      if (IS_SOLID[c.blocks[i]!] === 1) return i >> 8;
    return -1;
  }

  // -------------------------------------------------------------- Čiste funkcije seeda

  biomeAt(x: number, z: number): BiomeId {
    return terrainFor(this.seed).biomeAt(Math.floor(x), Math.floor(z));
  }

  findSpawn(): Vec3 {
    return { ...terrainFor(this.seed).start().spawn };
  }

  beaconSites(x: number, z: number, radius: number): Vec3[] {
    return terrainFor(this.seed).collectBeacons(x, z, radius).map((b) => ({ x: b.x, y: beaconY(b), z: b.z }));
  }

  // -------------------------------------------------------------- Učitavanje

  setViewDistance(chunks: number): void {
    const view = Math.max(1, Math.round(chunks));
    if (view === this.view) return;
    this.view = view;
    this.order = loadOrder(view);
    this.cursor = 0;
    if (!Number.isNaN(this.centerX)) this.unloadFar();
  }

  update(x: number, z: number): void {
    if (this.disposed) return;
    this.moveCenter(toChunk(x), toChunk(z));
    for (let n = 0; n < APPLY_PER_UPDATE && this.ready.length > 0; n++) this.apply(this.ready.shift()!);
    this.pump();
  }

  private moveCenter(cx: number, cz: number): void {
    if (cx === this.centerX && cz === this.centerZ) return;
    this.centerX = cx;
    this.centerZ = cz;
    this.cursor = 0;
    this.unloadFar();
  }

  private awaited(cx: number, cz: number): boolean {
    return this.waiters.some((w) => Math.abs(cx - w.cx) <= w.radius && Math.abs(cz - w.cz) <= w.radius);
  }

  private keeps(cx: number, cz: number): boolean {
    return inRange(cx - this.centerX, cz - this.centerZ, this.view + KEEP_EXTRA) || this.awaited(cx, cz);
  }

  private unloadFar(): void {
    for (const [key, c] of this.chunks) {
      if (this.keeps(c.cx, c.cz)) continue;
      this.chunks.delete(key);
      if (this.last === c) this.last = null;
      // Zapisuje se tek uz iduće spremanje, u istoj transakciji sa sadržajem ranca.
      if (c.dirty) this.saver.park(c);
      this.o.bus.emit('chunk:unloaded', { cx: c.cx, cz: c.cz });
    }
  }

  /** Pokreće poslove do ograničenja: prvo chunkove koje netko čeka, zatim najbliže. */
  private pump(): void {
    for (const w of this.waiters)
      for (let dx = -w.radius; dx <= w.radius; dx++)
        for (let dz = -w.radius; dz <= w.radius; dz++) {
          if (this.jobs.size >= MAX_JOBS) return;
          this.request(w.cx + dx, w.cz + dz);
        }
    while (this.cursor < this.order.length && this.jobs.size < MAX_JOBS) {
      const o = this.order[this.cursor++]!;
      this.request(this.centerX + o.dx, this.centerZ + o.dz);
    }
  }

  private request(cx: number, cz: number): void {
    const key = packKey(cx, cz);
    if (this.chunks.has(key) || this.jobs.has(key)) return;
    this.jobs.add(key);
    this.fetch(cx, cz, key).then(
      (c) => {
        if (this.disposed) return;
        this.fails.delete(key);
        // Dok netko čeka svijet se ne prikazuje, pa nema potrebe štedjeti okvir.
        if (this.waiters.length > 0) {
          this.apply(c);
          this.pump();
        } else this.ready.push(c);
      },
      (e: unknown) => this.retryLater(key, e),
    );
  }

  private async fetch(cx: number, cz: number, key: number): Promise<Chunk> {
    // Nezapisan chunk preuzima se tek u apply(), da pri odbacivanju ne bi nestao.
    if (this.saver.hasParked(key)) return new Chunk(cx, cz, EMPTY);
    const saved = await this.o.store.loadChunk(this.o.worldId, cx, cz).catch((e: unknown) => {
      // Bez ovoga bi jedan trajno oštećen zapis zauvijek zaključao cijeli svijet.
      if (!(e instanceof CorruptChunkError)) throw e;
      this.o.bus.emit('ui:toast', { text: 'Dio svijeta bio je oštećen i obnovljen je u izvornom obliku.', tone: 'bad' });
      return null;
    });
    return new Chunk(cx, cz, saved ?? (await this.generator.generate(cx, cz)));
  }

  /** Bez pouzdanog odgovora spremišta chunk se ne generira, jer bi prekrio igračeve izmjene. */
  private retryLater(key: number, error: unknown): void {
    if (this.disposed) return;
    const n = (this.fails.get(key) ?? 0) + 1;
    this.fails.set(key, n);
    if (n === 1) console.warn('Učitavanje chunka nije uspjelo; pokušat će se ponovno.', error);
    if (n === FAILS_BEFORE_REPORT) {
      const waiters = this.waiters;
      this.waiters = [];
      for (const w of waiters) w.reject(error);
    }
    const timer = setTimeout(() => {
      this.retries.delete(timer);
      this.jobs.delete(key);
      this.cursor = 0;
      this.pump();
    }, RETRY_MS);
    this.retries.add(timer);
  }

  private apply(fetched: Chunk): void {
    const { cx, cz } = fetched;
    const key = packKey(cx, cz);
    this.jobs.delete(key);
    if (!this.keeps(cx, cz)) return;
    const c = this.saver.reclaim(key) ?? fetched;
    if (c.blocks === EMPTY) {
      // Zapis je dovršen između zahtjeva i primjene: sadržaj je sada u spremištu.
      this.request(cx, cz);
      return;
    }
    this.chunks.set(key, c);
    this.o.bus.emit('chunk:loaded', { cx, cz });
    this.settleWaiters();
  }

  private settleWaiters(): void {
    if (this.waiters.length === 0) return;
    const done = this.waiters.filter((w) => this.areaLoaded(w));
    if (done.length === 0) return;
    this.waiters = this.waiters.filter((w) => !done.includes(w));
    for (const w of done) w.resolve();
  }

  private areaLoaded(w: Waiter): boolean {
    for (let dx = -w.radius; dx <= w.radius; dx++)
      for (let dz = -w.radius; dz <= w.radius; dz++) if (!this.chunks.has(packKey(w.cx + dx, w.cz + dz))) return false;
    return true;
  }

  whenReady(x: number, z: number, radius: number): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Svijet je zatvoren.'));
    return new Promise((resolve, reject) => {
      this.moveCenter(toChunk(x), toChunk(z));
      const r = Math.min(this.view + 1, Math.max(0, Math.ceil(radius)));
      this.waiters.push({ cx: this.centerX, cz: this.centerZ, radius: r, resolve, reject });
      while (this.ready.length > 0) this.apply(this.ready.shift()!);
      this.settleWaiters();
      this.pump();
    });
  }

  flush(capture: Capture): Promise<void> {
    return this.saver.save({ [Symbol.iterator]: () => this.chunks.values() }, capture);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.generator.dispose();
    for (const t of this.retries) clearTimeout(t);
    this.retries.clear();
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w.reject(new Error('Svijet je zatvoren.'));
    // Spremanje koje je već zatraženo smije završiti i nakon zatvaranja.
    for (const c of this.chunks.values()) if (c.dirty) this.saver.park(c);
    this.chunks.clear();
    this.ready.length = 0;
    this.jobs.clear();
    this.last = null;
  }
}

export function createWorld(o: WorldOptions): IWorld {
  return new World(o);
}

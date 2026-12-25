import {
  B, BEACON_RADIUS, BIOMES, CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, IS_SOLID, chunkKey, hash3, toChunk,
  type BlockId, type IChunk, type IPlayer, type IWorld, type Vec3,
} from '../shared';

const WAVE_SECONDS = 7;
const EDITS_PER_FRAME = 160;
const RETRY = 0.5;
const PLANT_CHANCE = 0.16;
/** Kraći stupci suhog debla vjerojatnije su panjevi ili igračeve grede nego stabla. */
const MIN_TREE = 3;

interface Edit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Izmjena vrijedi samo ako blok u međuvremenu nije promijenjen. */
  readonly from: BlockId;
  readonly to: BlockId;
}

interface Job {
  readonly cx: number;
  readonly cz: number;
  due: number;
  edits: Edit[] | null;
  next: number;
}

/** Vodoravna udaljenost točke od najbliže točke chunka. */
function chunkDistance(cx: number, cz: number, x: number, z: number): number {
  const dx = Math.max(cx * CHUNK_SIZE - x, 0, x - (cx + 1) * CHUNK_SIZE);
  const dz = Math.max(cz * CHUNK_SIZE - z, 0, z - (cz + 1) * CHUNK_SIZE);
  return Math.hypot(dx, dz);
}

/**
 * Val oživljavanja. Svaki se chunk obrađuje u jednom naletu, da se njegova mreža ne izrađuje
 * iznova desecima puta. Napredak se ne sprema: preostalo WITHERED tlo u krugu upaljenog
 * svjetionika samo je znak da chunk treba dovršiti, zato se tlo mijenja tek nakon drveća.
 */
export class Restoration {
  private readonly jobs = new Map<string, Job>();
  private now = 0;
  private player: IPlayer | null = null;

  constructor(private readonly world: IWorld, private readonly lit: readonly Vec3[]) {}

  attach(player: IPlayer): void {
    this.player = player;
  }

  startWave(beacon: Vec3): void {
    this.enqueueAround(beacon, WAVE_SECONDS / BEACON_RADIUS);
  }

  /** Dovršava prekinuti val iz prethodne igre. */
  resume(beacon: Vec3): void {
    this.enqueueAround(beacon, 0);
  }

  chunkLoaded(cx: number, cz: number): void {
    if (this.lit.some((b) => chunkDistance(cx, cz, b.x + 0.5, b.z + 0.5) < BEACON_RADIUS)) this.enqueue(cx, cz, this.now);
  }

  update(dt: number): void {
    this.now += dt;
    if (this.jobs.size === 0) return;
    let budget = EDITS_PER_FRAME;
    for (const [key, job] of this.jobs) {
      if (job.due > this.now) continue;
      const chunk = this.world.getChunk(job.cx, job.cz);
      if (!chunk) {
        // Ponovno učitavanje chunka vraća posao u red.
        this.jobs.delete(key);
        continue;
      }
      if (!job.edits) {
        if (!this.neighboursLoaded(job.cx, job.cz)) {
          job.due = this.now + RETRY;
          continue;
        }
        job.edits = this.plan(chunk);
      }
      while (budget > 0 && job.next < job.edits.length) {
        if (this.apply(job.edits[job.next++]!)) budget--;
      }
      if (job.next < job.edits.length) return;
      this.jobs.delete(key);
      if (budget <= 0) return;
    }
  }

  private enqueueAround(beacon: Vec3, secondsPerBlock: number): void {
    const x = beacon.x + 0.5;
    const z = beacon.z + 0.5;
    for (let cx = toChunk(x - BEACON_RADIUS); cx <= toChunk(x + BEACON_RADIUS); cx++) {
      for (let cz = toChunk(z - BEACON_RADIUS); cz <= toChunk(z + BEACON_RADIUS); cz++) {
        const d = chunkDistance(cx, cz, x, z);
        if (d < BEACON_RADIUS) this.enqueue(cx, cz, this.now + d * secondsPerBlock);
      }
    }
  }

  private enqueue(cx: number, cz: number, due: number): void {
    const key = chunkKey(cx, cz);
    // Započeti posao planiran je prije paljenja ovog svjetionika, pa se planira iznova.
    const old = this.jobs.get(key);
    this.jobs.set(key, { cx, cz, due: old ? Math.min(old.due, due) : due, edits: null, next: 0 });
  }

  /** Krošnje prelaze rub chunka; bez susjeda ostale bi odrezane. */
  private neighboursLoaded(cx: number, cz: number): boolean {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) if (!this.world.getChunk(cx + dx, cz + dz)) return false;
    }
    return true;
  }

  private inReach(x: number, z: number): boolean {
    return this.lit.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 <= BEACON_RADIUS * BEACON_RADIUS);
  }

  private find(chunk: IChunk, id: BlockId): Vec3[] {
    const out: Vec3[] = [];
    for (let i = chunk.blocks.indexOf(id); i >= 0; i = chunk.blocks.indexOf(id, i + 1)) {
      const x = chunk.cx * CHUNK_SIZE + (i % CHUNK_SIZE);
      const z = chunk.cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE);
      if (this.inReach(x, z)) out.push({ x, y: Math.floor(i / CHUNK_AREA), z });
    }
    return out;
  }

  private plan(chunk: IChunk): Edit[] {
    const ground = this.find(chunk, B.WITHERED);
    const edits: Edit[] = [];
    if (ground.length === 0) return edits;
    // Od vrha prema dnu: prekinuto stablo tako ostaje prepoznatljivo pri nastavku.
    for (const p of this.find(chunk, B.DEADWOOD).reverse()) {
      const biome = BIOMES[this.world.biomeAt(p.x, p.z)];
      if (this.isTreeTop(p)) this.planCrown(p, biome.leaf, edits);
      edits.push({ ...p, from: B.DEADWOOD, to: biome.trunk });
    }
    for (const p of ground) {
      const biome = BIOMES[this.world.biomeAt(p.x, p.z)];
      const h = hash3(this.world.seed, p.x, p.y, p.z);
      const plant = biome.plants[(h >>> 16) % biome.plants.length];
      // Biljke niču samo pod otvorenim nebom, da ne izrastu po podu skloništa.
      if (plant !== undefined && (h & 0xffff) / 0x10000 < PLANT_CHANCE && p.y + 1 < CHUNK_HEIGHT
        && p.y === this.world.surfaceY(p.x, p.z)) {
        edits.push({ x: p.x, y: p.y + 1, z: p.z, from: B.AIR, to: plant });
      }
      edits.push({ ...p, from: B.WITHERED, to: biome.surface });
    }
    return edits;
  }

  private isTreeTop({ x, y, z }: Vec3): boolean {
    if (this.world.getBlock(x, y + 1, z) !== B.AIR) return false;
    for (let i = 1; i < MIN_TREE; i++) if (this.world.getBlock(x, y - i, z) !== B.DEADWOOD) return false;
    return true;
  }

  private planCrown(top: Vec3, leaf: BlockId, edits: Edit[]): void {
    for (let dy = -1; dy <= 2; dy++) {
      const reach = dy < 1 ? 5 : dy === 1 ? 2 : 0;
      const y = top.y + dy;
      if (y >= CHUNK_HEIGHT) break;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const d = dx * dx + dz * dz;
          if (d > reach || (d === 0 && dy <= 0)) continue;
          const x = top.x + dx;
          const z = top.z + dz;
          // Vanjski rub je prorijeđen da krošnje ne budu jednake.
          if (d === 5 && hash3(this.world.seed, x, y, z) % 3 === 0) continue;
          edits.push({ x, y, z, from: B.AIR, to: leaf });
        }
      }
    }
  }

  private apply(e: Edit): boolean {
    if (this.world.getBlock(e.x, e.y, e.z) !== e.from) return false;
    if (e.from === B.AIR && IS_SOLID[e.to] && this.touchesPlayer(e)) return false;
    return this.world.setBlock(e.x, e.y, e.z, e.to);
  }

  private touchesPlayer(e: Edit): boolean {
    if (!this.player) return false;
    const { pos, width, height } = this.player.body;
    const r = width / 2 + 0.05;
    return pos.x + r > e.x && pos.x - r < e.x + 1 && pos.z + r > e.z && pos.z - r < e.z + 1
      && pos.y + height > e.y && pos.y < e.y + 1;
  }
}

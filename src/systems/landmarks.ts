import {
  B, CHUNK_AREA, CHUNK_SIZE, toChunk, type BlockId, type IEventBus, type IWorld,
} from '../shared';

export type LandmarkId = typeof B.LANTERN | typeof B.WORKSTUMP | typeof B.HEARTH;
interface Landmark {
  readonly id: BlockId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const TRACKED: readonly BlockId[] = [B.LANTERN, B.WORKSTUMP, B.HEARTH];
const NONE: readonly Landmark[] = [];
/** Brojčani ključ izbjegava stvaranje tekstova pri čestim upitima; vrijedi do +-32768 chunkova. */
const keyOf = (cx: number, cz: number): number => (cx + 0x8000) * 0x10000 + (cz + 0x8000);

/**
 * Popis svjetiljki i postaja po chunkovima. Chunk se pregleda tek pri prvom upitu, a poslije
 * se prate samo izmjene, pa su upiti bića o svjetlu jeftini.
 */
export class Landmarks {
  private readonly chunks = new Map<number, Landmark[]>();
  private readonly offs: (() => void)[];

  constructor(private readonly world: IWorld, bus: IEventBus) {
    this.offs = [
      bus.on('chunk:loaded', ({ cx, cz }) => this.chunks.delete(keyOf(cx, cz))),
      bus.on('chunk:unloaded', ({ cx, cz }) => this.chunks.delete(keyOf(cx, cz))),
      bus.on('block:changed', (e) => this.onChanged(e.x, e.y, e.z, e.prev, e.next)),
    ];
  }

  /** Je li blok zadane vrste unutar polumjera od točke. */
  near(id: LandmarkId, x: number, y: number, z: number, radius: number): boolean {
    const x1 = toChunk(x + radius);
    const z1 = toChunk(z + radius);
    for (let cx = toChunk(x - radius); cx <= x1; cx++) {
      for (let cz = toChunk(z - radius); cz <= z1; cz++) {
        for (const l of this.at(cx, cz)) {
          if (l.id !== id) continue;
          const dx = l.x + 0.5 - x;
          const dy = l.y + 0.5 - y;
          const dz = l.z + 0.5 - z;
          if (dx * dx + dy * dy + dz * dz <= radius * radius) return true;
        }
      }
    }
    return false;
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.chunks.clear();
  }

  private at(cx: number, cz: number): readonly Landmark[] {
    const key = keyOf(cx, cz);
    const known = this.chunks.get(key);
    if (known) return known;
    const chunk = this.world.getChunk(cx, cz);
    if (!chunk) return NONE;
    const found: Landmark[] = [];
    for (const id of TRACKED) {
      for (let i = chunk.blocks.indexOf(id); i >= 0; i = chunk.blocks.indexOf(id, i + 1)) {
        found.push({
          id,
          x: cx * CHUNK_SIZE + (i % CHUNK_SIZE),
          y: Math.floor(i / CHUNK_AREA),
          z: cz * CHUNK_SIZE + (Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE),
        });
      }
    }
    this.chunks.set(key, found);
    return found;
  }

  private onChanged(x: number, y: number, z: number, prev: BlockId, next: BlockId): void {
    const list = this.chunks.get(keyOf(toChunk(x), toChunk(z)));
    if (!list) return;
    if (TRACKED.includes(prev)) {
      const i = list.findIndex((l) => l.x === x && l.y === y && l.z === z);
      if (i >= 0) list.splice(i, 1);
    }
    if (TRACKED.includes(next)) list.push({ id: next, x, y, z });
  }
}

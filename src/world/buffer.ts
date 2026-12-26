import { B, CHUNK_HEIGHT, CHUNK_SIZE, CHUNK_VOLUME, type BlockId } from '../shared';

/** Chunk u izradi; upisuje se svjetskim koordinatama, a sve izvan chunka tiho se odbacuje. */
export class ChunkBuffer {
  readonly blocks = new Uint8Array(CHUNK_VOLUME);
  readonly x0: number;
  readonly z0: number;

  constructor(cx: number, cz: number) {
    this.x0 = cx * CHUNK_SIZE;
    this.z0 = cz * CHUNK_SIZE;
  }

  private index(x: number, y: number, z: number): number {
    const lx = x - this.x0;
    const lz = z - this.z0;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return -1;
    return lx + (lz << 4) + (y << 8);
  }

  set(x: number, y: number, z: number, id: BlockId): void {
    const i = this.index(x, y, z);
    if (i >= 0) this.blocks[i] = id;
  }

  /** Upisuje samo u zrak, pa redoslijed susjednih chunkova ne utječe na ishod. */
  fill(x: number, y: number, z: number, id: BlockId): void {
    const i = this.index(x, y, z);
    if (i >= 0 && this.blocks[i] === B.AIR) this.blocks[i] = id;
  }

  /** Deblo smije proći kroz lišće susjednog stabla. */
  trunk(x: number, y: number, z: number, id: BlockId): void {
    const i = this.index(x, y, z);
    if (i < 0) return;
    const old = this.blocks[i]!;
    if (old === B.AIR || old === B.LEAF_WIND || old === B.LEAF_EMBER || old === B.LEAF_FROST) this.blocks[i] = id;
  }

  ore(x: number, y: number, z: number, id: BlockId): void {
    const i = this.index(x, y, z);
    if (i < 0) return;
    const old = this.blocks[i]!;
    if (old === B.STORMSTONE || old === B.DEEPSTONE) this.blocks[i] = id;
  }
}

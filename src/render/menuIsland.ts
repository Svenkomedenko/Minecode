import { B, CHUNK_VOLUME, blockIndex, hash3, inHeight, toChunk, toLocal } from '../shared';
import { INPUT_SIZE } from './mesh/volume';

/** Vrh otoka na kojem stoji svjetionik. */
export const MENU_BEACON = { x: 0, y: 27, z: 0 };
const RADIUS = 13;
const TOP = 22;

/** Mali otok za glavni izbornik: četiri chunka oko ishodišta, uvijek isti. */
export class MenuIsland {
  private readonly chunks = new Map<string, Uint8Array>();

  constructor() {
    this.ground();
    this.beacon();
    this.tree(-6, 5, B.TRUNK_WIND, B.LEAF_WIND, 5);
    this.tree(7, -4, B.TRUNK_WIND, B.LEAF_WIND, 6);
    this.tree(-5, -7, B.TRUNK_EMBER, B.LEAF_EMBER, 4);
    this.shelter();
  }

  /** Ulaz za izradu mreže, isti oblik koji dobivaju workeri. */
  input(cx: number, cz: number): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(INPUT_SIZE);
    for (let c = 0; c < 9; c++) {
      const chunk = this.chunks.get(`${cx + (c % 3) - 1},${cz + Math.floor(c / 3) - 1}`);
      if (chunk) out.set(chunk, c * CHUNK_VOLUME);
    }
    return out;
  }

  private set(x: number, y: number, z: number, id: number, onlyAir = false): void {
    if (!inHeight(y)) return;
    const key = `${toChunk(x)},${toChunk(z)}`;
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = new Uint8Array(CHUNK_VOLUME)));
    const i = blockIndex(toLocal(x), y, toLocal(z));
    if (!onlyAir || c[i] === B.AIR) c[i] = id;
  }

  private height(x: number, z: number): number {
    return TOP + Math.round(Math.sin(x * 0.33) * 0.8 + Math.cos(z * 0.29) * 0.9 - Math.hypot(x, z) * 0.08);
  }

  private ground(): void {
    for (let z = -RADIUS; z <= RADIUS; z++)
      for (let x = -RADIUS; x <= RADIUS; x++) {
        const edge = Math.hypot(x, z * 1.12) + Math.sin(Math.atan2(z, x) * 5) * 1.3 + (hash3(3, x, 0, z) % 100) / 90;
        if (edge > RADIUS) continue;
        const top = this.height(x, z), depth = Math.ceil(((RADIUS - edge) / RADIUS) ** 0.8 * 14) + 1 + (hash3(4, x, 0, z) % 2);
        const pond = Math.hypot(x - 5, z - 6) < 2.7 && edge < RADIUS - 2;
        for (let k = 0; k < depth; k++) {
          const ore = hash3(5, x >> 1, k >> 1, z >> 1) % 13;
          const rock = ore === 0 ? B.ORE_EMBER : ore === 1 ? B.ORE_SPARK : k > 8 ? B.DEEPSTONE : B.STORMSTONE;
          this.set(x, top - k, z, k === 0 ? (pond ? B.WATER : B.MOSS_TEAL) : k === 1 && pond ? B.GLASS_SAND : k < 3 ? B.LOAM : rock);
        }
        const r = hash3(6, x, 0, z) % 100;
        if (!pond && Math.hypot(x, z) > 3 && r < 22) this.set(x, top + 1, z, r < 15 ? B.WINDGRASS : r < 18 ? B.CLOUDBERRY : B.EMBERBLOOM);
      }
  }

  private beacon(): void {
    for (let y = TOP - 1; y < MENU_BEACON.y; y++) {
      const r = y < TOP + 2 ? 2 : 1;
      for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (Math.abs(x) + Math.abs(z) <= r) this.set(x, y, z, B.ANCIENT);
    }
    this.set(MENU_BEACON.x, MENU_BEACON.y, MENU_BEACON.z, B.BEACON_ON);
  }

  private tree(x: number, z: number, trunk: number, leaf: number, h: number): void {
    const y0 = this.height(x, z);
    for (let y = 1; y <= h; y++) this.set(x, y0 + y, z, trunk);
    for (let dy = -1; dy <= 2; dy++)
      for (let dz = -2; dz <= 2; dz++)
        for (let dx = -2; dx <= 2; dx++) if (dx * dx + dz * dz + dy * dy * 1.7 < 6.4) this.set(x + dx, y0 + h + dy, z + dz, leaf, true);
  }

  private shelter(): void {
    const x0 = -10, z0 = -2, y0 = this.height(-8, 0);
    for (let x = 0; x < 4; x++)
      for (let z = 0; z < 4; z++) {
        const wall = x === 0 || x === 3 || z === 0 || z === 3;
        this.set(x0 + x, y0, z0 + z, B.PLANKS);
        for (let y = 1; y <= 3; y++) {
          const door = x === 3 && z === 1 && y < 3;
          this.set(x0 + x, y0 + y, z0 + z, wall && !door ? (y === 2 && (x + z) % 2 === 1 ? B.SKYGLASS : B.PLANKS) : B.AIR);
        }
        this.set(x0 + x, y0 + 4, z0 + z, B.THATCH);
      }
    this.set(x0 + 1, y0 + 1, z0 + 2, B.LANTERN);
    this.set(x0 + 5, y0 + 1, z0 + 2, B.LANTERN);
  }
}

/** Srednji chunkovi scene izbornika. */
export const MENU_CHUNKS: readonly (readonly [cx: number, cz: number])[] = [[-1, -1], [0, -1], [-1, 0], [0, 0]];
export const MENU_CENTER_Y = TOP + 2;

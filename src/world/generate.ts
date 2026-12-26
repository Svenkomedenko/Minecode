import { B, BIOMES, CHUNK_SIZE, hash3 } from '../shared';
import { ChunkBuffer } from './buffer';
import { placeOres } from './ores';
import { placeRuins } from './ruins';
import { StoneField } from './stones';
import { Column, Terrain } from './terrain';
import { growTrees } from './trees';

interface Context {
  readonly terrain: Terrain;
  readonly stones: StoneField;
}

/** Pripremljeni podaci zadnjeg seeda; ubrzavaju uzastopne chunkove i ne mijenjaju ishod. */
let context: Context | null = null;

export function terrainFor(seed: number): Terrain {
  return contextFor(seed).terrain;
}

function contextFor(seed: number): Context {
  if (context?.terrain.seed !== seed) {
    const terrain = new Terrain(seed);
    context = { terrain, stones: new StoneField(terrain) };
  }
  return context!;
}

const columns = Array.from({ length: CHUNK_SIZE * CHUNK_SIZE }, () => new Column());

/** Tlo, špilje i voda; vraća najviši čvrsti blok u chunku ili -1 za prazninu. */
function fillGround(t: Terrain, buf: ChunkBuffer): number {
  let maxTop = -1;
  for (let lz = 0; lz < CHUNK_SIZE; lz++)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const x = buf.x0 + lx;
      const z = buf.z0 + lz;
      const c = columns[lx + lz * CHUNK_SIZE]!;
      t.column(x, z, c);
      if (!c.island) continue;
      const roof = t.roof(x, z, c);
      maxTop = Math.max(maxTop, c.top, c.water);
      let i = lx + lz * CHUNK_SIZE + c.bottom * 256;
      let below = false;
      for (let y = c.bottom; y <= c.top; y++, i += 256) {
        const open = t.isCarved(x, y, z, c, roof);
        if (!open) buf.blocks[i] = t.soil(x, y, z, c);
        else if (below && c.top - y > 5 && hash3(t.seed, x, y, z) % 100 < 6) buf.blocks[i] = B.GLOWCAP;
        below = !open;
      }
      for (let y = c.top + 1; y <= c.water; y++, i += 256) buf.blocks[i] = B.WATER;
      // Led prekriva hladna jezera, ali ostavlja otvore za ulazak u vodu.
      if (c.water >= 0 && c.biome === 2 && t.hasIce(x, z)) buf.blocks[i - 256] = B.ICE;
    }
  return maxTop;
}

function placePlants(t: Terrain, buf: ChunkBuffer): void {
  for (let lz = 0; lz < CHUNK_SIZE; lz++)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const c = columns[lx + lz * CHUNK_SIZE]!;
      if (!c.island || c.lake < 2.2 || t.isWithered(c)) continue;
      const i = lx + lz * CHUNK_SIZE + (c.top << 8);
      const plants = BIOMES[c.biome].plants;
      if (buf.blocks[i] !== BIOMES[c.biome].surface || buf.blocks[i + 256] !== B.AIR) continue;
      const x = buf.x0 + lx;
      const z = buf.z0 + lz;
      const h = hash3(t.seed, x, 91, z);
      if ((h & 0xffff) / 65536 > t.meadow(x, z) || !t.clearOfSpawn(x, z, 1)) continue;
      const pick = (h >>> 16) % 100;
      buf.blocks[i + 256] = plants[pick < 58 ? 0 : pick < 86 ? 1 : 2]!;
    }
}

/** Potpuno generiran chunk; čista funkcija seeda i koordinata. */
export function generateChunk(seed: number, cx: number, cz: number): Uint8Array {
  const { terrain, stones } = contextFor(seed);
  const buf = new ChunkBuffer(cx, cz);
  const maxTop = fillGround(terrain, buf);
  if (maxTop >= 0) placeOres(terrain, buf, maxTop);
  placeRuins(terrain, buf);
  stones.place(buf);
  growTrees(terrain, buf);
  if (maxTop >= 0) placePlants(terrain, buf);
  return buf.blocks;
}

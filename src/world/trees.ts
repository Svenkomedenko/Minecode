import { B, BIOMES, hash3 } from '../shared';
import type { ChunkBuffer } from './buffer';
import { Column, type Terrain } from './terrain';

/** Najveći vodoravni doseg krošnje od debla; toliko se gleda preko ruba chunka. */
const TREE_REACH = 6;
const TREE_CELL = 6;

const chance = (h: number, salt: number): number => hash3(h, salt, 0, 0) / 4294967296;

/** Vjetrovo stablo: deblo se svija niz vjetar, a krošnja vuče za njim poput zastave. */
function windTree(buf: ChunkBuffer, x: number, y: number, z: number, h: number, wind: number): void {
  const tall = 6 + (h % 3);
  const wx = Math.cos(wind);
  const wz = Math.sin(wind);
  let tx = x;
  let tz = z;
  for (let k = 0; k < tall; k++) {
    const lean = Math.max(0, k - tall + 3) * 0.75;
    const nx = x + Math.round(wx * lean);
    const nz = z + Math.round(wz * lean);
    // Prijelaz ukoso popunjava se da deblo ostane povezano stranicama.
    if (nx !== tx && nz !== tz) buf.trunk(nx, y + k, tz, B.TRUNK_WIND);
    if (nx !== tx || nz !== tz) buf.trunk(tx, y + k, tz, B.TRUNK_WIND);
    tx = nx;
    tz = nz;
    buf.trunk(tx, y + k, tz, B.TRUNK_WIND);
  }
  for (let layer = 0; layer < 4; layer++) {
    const long = [3.4, 3, 2.3, 1.3][layer]!;
    const wide = [1.5, 2.1, 1.7, 1][layer]!;
    const shift = [1.6, 1.1, 0.6, 0.1][layer]!;
    for (let dx = -4; dx <= 4; dx++)
      for (let dz = -4; dz <= 4; dz++) {
        const along = dx * wx + dz * wz - shift;
        const across = dz * wx - dx * wz;
        const d = (along * along) / (long * long) + (across * across) / (wide * wide);
        if (d > 1 || (d > 0.62 && chance(h, dx * 31 + dz * 7 + layer * 101) < 0.3)) continue;
        buf.fill(tx + dx, y + tall - 2 + layer, tz + dz, B.LEAF_WIND);
      }
  }
}

/** Žarno stablo: visoko tanko deblo s dva ili tri kišobrana spuštenih rubova. */
function emberTree(buf: ChunkBuffer, x: number, y: number, z: number, h: number): void {
  const tiers = 2 + (h % 2);
  const tall = 4 + tiers * 2 + ((h >>> 3) % 2);
  for (let k = 0; k < tall; k++) buf.trunk(x, y + k, z, B.TRUNK_EMBER);
  for (let t = 0; t < tiers; t++) {
    const r = 1.6 + t * 0.9 + chance(h, t + 50) * 0.5;
    const top = y + tall - t * 3;
    const n = Math.ceil(r);
    for (let dx = -n; dx <= n; dx++)
      for (let dz = -n; dz <= n; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r + 0.35) continue;
        const brim = d > r - 0.65;
        buf.fill(x + dx, top - (brim ? 1 : 0), z + dz, B.LEAF_EMBER);
        // Resice koje vise s ruba kišobrana.
        if (brim && chance(h, dx * 17 + dz * 29 + t * 97) < 0.18) buf.fill(x + dx, top - 2, z + dz, B.LEAF_EMBER);
      }
  }
}

const SPIRAL_X = [1, 1, 0, -1, -1, -1, 0, 1] as const;
const SPIRAL_Z = [0, 1, 1, 1, 0, -1, -1, -1] as const;

/** Mrazno stablo: uzak šiljak čije se iglice zavojito penju oko debla. */
function frostTree(buf: ChunkBuffer, x: number, y: number, z: number, h: number): void {
  const tall = 8 + (h % 4);
  for (let k = 0; k < tall; k++) buf.trunk(x, y + k, z, B.TRUNK_FROST);
  for (let k = 0; k < 3; k++) buf.fill(x, y + tall + k, z, B.LEAF_FROST);
  for (let k = 2; k <= tall; k++) {
    for (let a = 0; a < 8; a += 2) buf.fill(x + SPIRAL_X[a]!, y + k, z + SPIRAL_Z[a]!, B.LEAF_FROST);
    const arm = k > tall - 3 ? 1 : 2;
    for (let s = 0; s < 2; s++) {
      const a = (h + k + s * 4) & 7;
      const ax = SPIRAL_X[a]!;
      const az = SPIRAL_Z[a]!;
      for (let r = 1; r <= arm; r++) {
        buf.fill(x + ax * r, y + k, z + az * r, B.LEAF_FROST);
        buf.fill(x + ax * r + (az === 0 ? 0 : 1), y + k, z + az * r + (az === 0 ? 1 : 0), B.LEAF_FROST);
      }
    }
  }
}

/** Suho stablo u ugaslom krugu: okomit stup s ponekom granom, bez lišća. */
function deadTree(buf: ChunkBuffer, x: number, y: number, z: number, h: number): void {
  const tall = 3 + (h % 4);
  for (let k = 0; k < tall; k++) buf.trunk(x, y + k, z, B.DEADWOOD);
  if (tall < 4) return;
  const a = (h >>> 4) & 6;
  buf.fill(x + SPIRAL_X[a]!, y + tall - 2, z + SPIRAL_Z[a]!, B.DEADWOOD);
  if ((h & 64) !== 0) buf.fill(x - SPIRAL_X[a]!, y + tall - 2, z - SPIRAL_Z[a]!, B.DEADWOOD);
}

const col = new Column();

function plant(t: Terrain, buf: ChunkBuffer, x: number, z: number, h: number, wind: number, forced: boolean): void {
  t.column(x, z, col);
  if (!col.island || col.rim < 2.2 || col.lake < 2.4 || col.beaconDist < 6) return;
  const giant = col.island.giant;
  if (!forced) {
    if (!t.clearOfSpawn(x, z, 9)) return;
    const wood = t.forest(x, z);
    const density = col.biome === 1 ? 0.45 + wood * 0.5 : col.biome === 2 ? 0.24 + wood * 0.5 : 0.36 + wood * 0.6;
    if (chance(h, 1) > (giant ? density : density * 0.8)) return;
  }
  if (t.isCarved(x, col.top, z, col, t.roof(x, z, col))) return;
  const y = col.top + 1;
  if (t.isWithered(col)) deadTree(buf, x, y, z, h);
  else if (BIOMES[col.biome].trunk === B.TRUNK_WIND) windTree(buf, x, y, z, h, wind);
  else if (BIOMES[col.biome].trunk === B.TRUNK_EMBER) emberTree(buf, x, y, z, h);
  else frostTree(buf, x, y, z, h);
}

/** Upisuje dijelove svih stabala koja dosežu chunk, uvijek istim redom. */
export function growTrees(t: Terrain, buf: ChunkBuffer): void {
  const wind = (hash3(t.seed, 5, 51, 5) / 4294967296) * Math.PI * 2;
  const x0 = buf.x0 - TREE_REACH;
  const z0 = buf.z0 - TREE_REACH;
  const x1 = buf.x0 + 15 + TREE_REACH;
  const z1 = buf.z0 + 15 + TREE_REACH;
  const starters = t.start().trees;
  for (const s of starters)
    if (s.x >= x0 && s.x <= x1 && s.z >= z0 && s.z <= z1) plant(t, buf, s.x, s.z, hash3(t.seed, s.x, 52, s.z), wind, true);
  for (let i = Math.floor(x0 / TREE_CELL); i <= Math.floor(x1 / TREE_CELL); i++)
    for (let j = Math.floor(z0 / TREE_CELL); j <= Math.floor(z1 / TREE_CELL); j++) {
      const h = hash3(t.seed, i, 53, j);
      const x = i * TREE_CELL + (h % 4);
      const z = j * TREE_CELL + ((h >>> 8) % 4);
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (starters.some((s) => Math.abs(s.x - x) < 4 && Math.abs(s.z - z) < 4)) continue;
      plant(t, buf, x, z, hash3(h, 1, 54, 0), wind, false);
    }
}

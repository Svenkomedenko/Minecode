import { B, hash3, mulberry32, type BlockId } from '../shared';
import type { ChunkBuffer } from './buffer';
import { Column, type Terrain } from './terrain';

const VEIN_CELL = 7;
const VEIN_REACH = 2;

interface Vein {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly id: BlockId;
}

/** Je li dio zajamčene žile: križ od sedam blokova s dva ugla. */
const inCross = (dx: number, dy: number, dz: number): boolean =>
  Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 1 || (dy === 0 && dx === dz && Math.abs(dx) === 1);

const col = new Column();

/** Nasumične žile u ćelijama prostora; vrsta ovisi o dubini i blizini špilje. */
function scatter(t: Terrain, buf: ChunkBuffer, maxTop: number): void {
  const i0 = Math.floor((buf.x0 - VEIN_REACH) / VEIN_CELL);
  const i1 = Math.floor((buf.x0 + 15 + VEIN_REACH) / VEIN_CELL);
  const j0 = Math.floor((buf.z0 - VEIN_REACH) / VEIN_CELL);
  const j1 = Math.floor((buf.z0 + 15 + VEIN_REACH) / VEIN_CELL);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++)
      for (let k = 0; k * VEIN_CELL <= maxTop; k++) {
        const h = hash3(t.seed, i, 61 + k, j);
        const roll = (h & 0xffff) / 65536;
        if (roll > 0.62) continue;
        const x = i * VEIN_CELL + ((h >>> 16) % VEIN_CELL);
        const y = k * VEIN_CELL + ((h >>> 20) % VEIN_CELL);
        const z = j * VEIN_CELL + ((h >>> 24) % VEIN_CELL);
        t.column(x, z, col);
        const depth = col.top - y;
        if (!col.island || depth < 4 || y < col.bottom - 1) continue;
        let id: BlockId = B.ORE_EMBER;
        if (depth >= 11 && roll < 0.3 && (roll < 0.035 || (roll < 0.16 && t.caveField(x, y, z) < 1.9))) id = B.ORE_SPARK;
        else if (depth >= 7 && roll < 0.27) id = B.ORE_THUNDER;
        else if (roll < 0.2) continue;
        const r = id === B.ORE_SPARK ? 1.15 : 1.2 + ((h >>> 28) / 15) * 0.7;
        for (let dy = -VEIN_REACH; dy <= VEIN_REACH; dy++)
          for (let dz = -VEIN_REACH; dz <= VEIN_REACH; dz++)
            for (let dx = -VEIN_REACH; dx <= VEIN_REACH; dx++) {
              const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d <= r - (hash3(h, dx, dy, dz) & 3) * 0.15) buf.ore(x + dx, y + dy, z + dz, id);
            }
      }
}

/** Žile početnog otoka koje svakom seedu jamče rudu za prvi svjetionik. */
function planStarterVeins(t: Terrain): readonly Vein[] {
  const rng = mulberry32(hash3(t.seed, 7, 62, 7));
  const out: Vein[] = [];
  const want: readonly [BlockId, number, number][] = [[B.ORE_SPARK, 3, 10], [B.ORE_THUNDER, 4, 8], [B.ORE_EMBER, 4, 5]];
  for (const [id, count, minDepth] of want) {
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < count; tries++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 24;
      const x = Math.round(Math.cos(a) * d);
      const z = Math.round(Math.sin(a) * d);
      t.column(x, z, col);
      const lo = col.bottom + 2;
      const hi = col.top - minDepth;
      const y = lo + Math.floor(rng() * (hi - lo + 1));
      if (!col.island || hi < lo || out.some((v) => Math.hypot(v.x - x, v.y - y, v.z - z) < 4.5)) continue;
      if (countStone(t, x, y, z) < 7) continue;
      out.push({ x, y, z, id });
      placed++;
    }
  }
  return out;
}

function countStone(t: Terrain, x: number, y: number, z: number): number {
  let n = 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      t.column(x + dx, z + dz, col);
      const roof = t.roof(x + dx, z + dz, col);
      for (let dy = -1; dy <= 1; dy++) {
        if (!inCross(dx, dy, dz) || !col.island || y + dy < col.bottom || y + dy > col.top - 5) continue;
        if (!t.isCarved(x + dx, y + dy, z + dz, col, roof)) n++;
      }
    }
  return n;
}

const planned = new WeakMap<Terrain, readonly Vein[]>();

export function placeOres(t: Terrain, buf: ChunkBuffer, maxTop: number): void {
  let starters = planned.get(t);
  if (!starters) planned.set(t, (starters = planStarterVeins(t)));
  for (const v of starters) {
    if (v.x < buf.x0 - 1 || v.x > buf.x0 + 16 || v.z < buf.z0 - 1 || v.z > buf.z0 + 16) continue;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) if (inCross(dx, dy, dz)) buf.ore(v.x + dx, v.y + dy, v.z + dz, v.id);
  }
  scatter(t, buf, maxTop);
}

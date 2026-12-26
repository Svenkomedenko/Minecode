import { BLOCKS_CREATURES, B, CHUNK_HEIGHT, type IBlockReader, type Vec3 } from '../../shared';

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;

export const isWall = (world: IBlockReader, x: number, y: number, z: number): boolean =>
  BLOCKS_CREATURES[world.getBlock(x, y, z)] === 1;

/**
 * Vidi li se točka B iz točke A: prolazi redom sve blokove na pravcu. Zavjesa i staklo
 * zaklanjaju kao i zid, da sklonište bude sigurno i kad se kroz njega vidi.
 */
export function hasLineOfSight(world: IBlockReader, ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  let x = Math.floor(ax);
  let y = Math.floor(ay);
  let z = Math.floor(az);
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const sx = dx > 0 ? 1 : -1;
  const sy = dy > 0 ? 1 : -1;
  const sz = dz > 0 ? 1 : -1;
  const stepX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const stepY = dy === 0 ? Infinity : Math.abs(1 / dy);
  const stepZ = dz === 0 ? Infinity : Math.abs(1 / dz);
  let tx = dx === 0 ? Infinity : (dx > 0 ? x + 1 - ax : ax - x) * stepX;
  let ty = dy === 0 ? Infinity : (dy > 0 ? y + 1 - ay : ay - y) * stepY;
  let tz = dz === 0 ? Infinity : (dz > 0 ? z + 1 - az : az - z) * stepZ;
  for (;;) {
    if (isWall(world, x, y, z)) return false;
    if (Math.min(tx, ty, tz) > 1) return true;
    if (tx <= ty && tx <= tz) {
      x += sx;
      tx += stepX;
    } else if (ty <= tz) {
      y += sy;
      ty += stepY;
    } else {
      z += sz;
      tz += stepZ;
    }
  }
}

/** Je li iznad točke otvoreno nebo (bez ikakva krova, pa ni vode ili zavjese). */
export function isUnderSky(world: IBlockReader, x: number, y: number, z: number): boolean {
  for (let h = y; h < CHUNK_HEIGHT; h++) {
    if (isWall(world, x, h, z) || world.getBlock(x, h, z) === B.WATER) return false;
  }
  return true;
}

/** Visina gornje plohe tla ispod y, ili null ako je unutar depth blokova praznina. Voda se računa kao tlo. */
export function floorBelow(world: IBlockReader, x: number, y: number, z: number, depth: number): number | null {
  const top = Math.floor(y);
  for (let h = top; h >= top - depth; h--) {
    if (isWall(world, x, h, z) || world.getBlock(x, h, z) === B.WATER) return h + 1;
  }
  return null;
}

/**
 * Pripada li slobodna ćelija prostoru većem od limit ćelija. Zatvoreno sklonište ili ukopana
 * soba ne prolazi, pa se u njoj ne mogu stvoriti neprijatelji.
 */
export function isSpacious(world: IBlockReader, x: number, y: number, z: number, limit: number): boolean {
  const seen = new Set<string>([`${x},${y},${z}`]);
  const queue: Vec3[] = [{ x, y, z }];
  for (const c of queue) {
    if (seen.size > limit) return true;
    for (const [dx, dy, dz] of SIDES) {
      const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
      const key = `${n.x},${n.y},${n.z}`;
      if (seen.has(key) || isWall(world, n.x, n.y, n.z)) continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return false;
}

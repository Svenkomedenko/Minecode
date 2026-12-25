import { B, hash3 } from '../shared';
import type { ChunkBuffer } from './buffer';
import { PLATFORM_RADIUS, type Beacon, type Terrain } from './terrain';

const RING = 3;

/** Visina bloka svjetionika na stupu. */
export const beaconY = (b: Beacon): number => b.ground + b.pillar + 1;

/** Ruševina: okrnjen podest, krug polomljenih stupića i stup sa svjetionikom. */
function build(buf: ChunkBuffer, b: Beacon, seed: number): void {
  const n = Math.ceil(PLATFORM_RADIUS);
  for (let dx = -n; dx <= n; dx++)
    for (let dz = -n; dz <= n; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > PLATFORM_RADIUS) continue;
      const h = hash3(seed, b.x + dx, 81, b.z + dz);
      // Vanjske ploče ponegdje nedostaju; sredina je uvijek cijela.
      if (d < 2 || h % 5 !== 0) buf.set(b.x + dx, b.ground, b.z + dz, B.ANCIENT);
      if (d < 2) buf.set(b.x + dx, b.ground - 1, b.z + dz, B.ANCIENT);
    }
  const turn = hash3(seed, b.x, 82, b.z);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + (turn % 100) / 100;
    const tall = (turn >>> (8 + k * 2)) & 3;
    const x = b.x + Math.round(Math.cos(a) * RING);
    const z = b.z + Math.round(Math.sin(a) * RING);
    if (tall > 0) buf.set(x, b.ground, z, B.ANCIENT);
    for (let y = 1; y <= tall; y++) buf.set(x, b.ground + y, z, B.ANCIENT);
  }
  for (let y = 1; y <= b.pillar; y++) buf.set(b.x, b.ground + y, b.z, B.ANCIENT);
  buf.set(b.x, beaconY(b), b.z, B.BEACON_OFF);
}

export function placeRuins(t: Terrain, buf: ChunkBuffer): void {
  for (const b of t.collectBeacons(buf.x0 + 8, buf.z0 + 8, 16)) build(buf, b, t.seed);
}

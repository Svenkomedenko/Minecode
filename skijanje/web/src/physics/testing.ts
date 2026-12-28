import type { IMountain, Obstacle, SkiInput, SurfaceSample } from '../shared/contracts';
import type { MountainData } from '../shared/mountain-types';

/** Analitička planina za provjere: visina je zadana funkcija, a podloga jednaka posvuda. */
export interface FakeMountainOptions {
  height(x: number, z: number): number;
  surface?: Partial<SurfaceSample>;
  obstacles?: Obstacle[];
  nets?: MountainData['nets'];
}

const EMPTY: MountainData = {
  version: 1, size: 3072, cells: 1024, minHeight: 0, heightScale: 1, farSize: 0, farCells: 0, farMinHeight: 0, farHeightScale: 1,
  pistes: [], lifts: [], races: [], kickers: [], moguls: [], props: [], nets: [], spawns: [],
  tutorial: { start: { x: 0, y: 0, z: 0, heading: 0 }, end: { x: 0, y: 0, z: 0, heading: 0 } },
  bounds: { minX: -1500, maxX: 1500, minZ: -1500, maxZ: 1500 },
};

export function fakeMountain(o: FakeMountainOptions): IMountain {
  const e = 0.05;
  const surface: SurfaceSample = { groomed: 1, powder: 0, ice: 0, rock: 0, sdf: 32, lateral: 0, ...o.surface };
  const all = o.obstacles ?? [];
  return {
    data: { ...EMPTY, nets: o.nets ?? [] },
    height: o.height,
    terrainHeight: o.height,
    normal(x, z, out) {
      const nx = (o.height(x - e, z) - o.height(x + e, z)) / (2 * e);
      const nz = (o.height(x, z - e) - o.height(x, z + e)) / (2 * e);
      const l = 1 / Math.hypot(nx, 1, nz);
      out.x = nx * l; out.y = l; out.z = nz * l;
      return out;
    },
    surface(_x, _z, out) { return Object.assign(out, surface); },
    obstacles(x, z, radius, out) {
      let n = 0;
      for (const a of all) if (Math.hypot(a.x - x, a.z - z) < a.radius + radius) out[n++] = a;
      return n;
    },
    nearestPiste(_x, _z, out) { out.piste = null; out.t = 0; out.lateral = 0; out.distance = 1e6; return out; },
    raw: {
      heights: new Float32Array(), sdf: new Uint8Array(), ice: new Uint8Array(), rock: new Uint8Array(), forest: new Uint8Array(),
      lateral: new Int16Array(), far: new Float32Array(), trees: new Float32Array(), rocks: new Float32Array(),
    },
  };
}

/** Ravna padina zadanog nagiba koja pada prema +Z. */
export function plane(degrees: number, surface?: Partial<SurfaceSample>): IMountain {
  const k = Math.tan(degrees * Math.PI / 180);
  return surface ? fakeMountain({ height: (_x, z) => 2000 - k * z, surface }) : fakeMountain({ height: (_x, z) => 2000 - k * z });
}

export const NO_INPUT: Readonly<SkiInput> = Object.freeze({ steer: 0, edge: 0, wedge: 0, brake: 0, tuck: 0, pole: 0, jump: false, foreAft: 0 });

export function input(patch: Partial<SkiInput>): SkiInput { return { ...NO_INPUT, ...patch }; }

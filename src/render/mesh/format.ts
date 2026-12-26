/**
 * Zapis vrha u dva 32-bitna broja.
 * a: x*16 (9 b) | z*16 (9 b) | y*16 (11 b) | smjer (3 b)
 * b: sloj (7 b) | u (5 b) | v (7 b) | sjena (2 b) | nebo*2 (5 b) | svjetlo*2 (5 b) | njihanje (1 b)
 */
export const UNITS = 16;
export const DIR_CROSS = 6;

export const packA = (x: number, y: number, z: number, dir: number): number =>
  (x | (z << 9) | (y << 18) | (dir << 29)) >>> 0;

export const packB = (layer: number, u: number, v: number, ao: number, sky: number, block: number, sway: number): number =>
  (layer | (u << 7) | (v << 12) | (ao << 19) | (sky << 21) | (block << 26) | (sway << 31)) >>> 0;

export interface Vertex {
  x: number; y: number; z: number; dir: number;
  layer: number; u: number; v: number; ao: number; sky: number; block: number; sway: number;
}

export function unpack(a: number, b: number): Vertex {
  return {
    x: (a & 511) / UNITS, z: ((a >>> 9) & 511) / UNITS, y: ((a >>> 18) & 2047) / UNITS, dir: a >>> 29,
    layer: b & 127, u: (b >>> 7) & 31, v: (b >>> 12) & 127, ao: (b >>> 19) & 3,
    sky: ((b >>> 21) & 31) / 2, block: ((b >>> 26) & 31) / 2, sway: b >>> 31,
  };
}

export interface FaceAxes {
  /** Os normale (0 x, 1 y, 2 z) i njezin predznak. */
  axis: number;
  sign: number;
  /** Vodoravna i okomita os teksture gledano izvana, s predznakom. */
  a: number;
  aSign: number;
  b: number;
  bSign: number;
}

/** Redoslijed smjerova: +X, -X, +Y, -Y, +Z, -Z. */
export const FACES: readonly FaceAxes[] = [
  { axis: 0, sign: 1, a: 2, aSign: -1, b: 1, bSign: 1 },
  { axis: 0, sign: -1, a: 2, aSign: 1, b: 1, bSign: 1 },
  { axis: 1, sign: 1, a: 0, aSign: 1, b: 2, bSign: -1 },
  { axis: 1, sign: -1, a: 0, aSign: 1, b: 2, bSign: 1 },
  { axis: 2, sign: 1, a: 0, aSign: 1, b: 1, bSign: 1 },
  { axis: 2, sign: -1, a: 0, aSign: -1, b: 1, bSign: 1 },
];

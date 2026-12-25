import { CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE } from './constants';

/** Raspored bloka u polju chunka: x najbrže, zatim z, zatim y. */
export const blockIndex = (lx: number, y: number, lz: number): number =>
  lx + lz * CHUNK_SIZE + y * CHUNK_AREA;

export const toChunk = (w: number): number => Math.floor(w / CHUNK_SIZE);
export const toLocal = (w: number): number => ((w % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
export const inHeight = (y: number): boolean => y >= 0 && y < CHUNK_HEIGHT;

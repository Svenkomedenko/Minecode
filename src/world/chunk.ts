import type { IChunk } from '../shared';

/** Učitani chunk; razlika verzija pokazuje ima li izmjena koje nisu u spremištu. */
export class Chunk implements IChunk {
  version = 0;
  savedVersion = 0;

  constructor(readonly cx: number, readonly cz: number, readonly blocks: Uint8Array) {}

  get dirty(): boolean {
    return this.version !== this.savedVersion;
  }
}

/** Brojčani ključ koji stane u mali cijeli broj; jedinstven unutar 32768 chunkova. */
export const packKey = (cx: number, cz: number): number => ((cx & 0x7fff) << 15) | (cz & 0x7fff);

import { B, CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, CHUNK_VOLUME, IS_OPAQUE } from '../../shared';

/** Radni prostor posla: 3x3 chunka uz po jedan prazan red ispod i iznad svijeta. */
export const VW = CHUNK_SIZE * 3;
export const VH = CHUNK_HEIGHT + 2;
export const VAREA = VW * VW;
export const VSIZE = VAREA * VH;
/** Ulaz posla: devet chunkova redom (dz+1)*3 + (dx+1). */
export const INPUT_SIZE = CHUNK_VOLUME * 9;

/** Koordinate volumena: x i z pomaknuti za 16, y za 1. */
export const vIndex = (x: number, y: number, z: number): number =>
  x + CHUNK_SIZE + (z + CHUNK_SIZE) * VW + (y + 1) * VAREA;

/**
 * Blokovi koji skrivaju susjednu stranicu. Vratna zavjesa je iznimka: igrač kroz nju
 * prolazi, pa bi se iznutra vidjele rupe u zidovima oko nje.
 */
export const OCCLUDES: Uint8Array = Uint8Array.from({ length: 256 }, (_, id) => (IS_OPAQUE[id] === 1 && id !== B.CURTAIN ? 1 : 0));

/** Slaže devet chunkova u volumen. */
export function assembleVolume(input: Uint8Array, out: Uint8Array): void {
  for (let c = 0; c < 9; c++) {
    const ox = (c % 3) * CHUNK_SIZE, oz = Math.floor(c / 3) * CHUNK_SIZE;
    let src = c * CHUNK_VOLUME;
    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      let dst = ox + oz * VW + (y + 1) * VAREA;
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) out[dst + x] = input[src + x]!;
        src += CHUNK_SIZE;
        dst += VW;
      }
    }
  }
}

export interface YRange { min: number; max: number }

/** Najniži i najviši sloj s blokovima u dijelu ulaza; min > max znači prazno. */
export function occupiedRange(input: Uint8Array, from: number, to: number, out: YRange): YRange {
  out.min = CHUNK_HEIGHT;
  out.max = -1;
  for (let c = from; c < to; c++) {
    const base = c * CHUNK_VOLUME;
    for (let y = 0; y < out.min; y++) if (layerUsed(input, base + y * CHUNK_AREA)) { out.min = y; break; }
    for (let y = CHUNK_HEIGHT - 1; y > out.max; y--) if (layerUsed(input, base + y * CHUNK_AREA)) { out.max = y; break; }
  }
  return out;
}

function layerUsed(input: Uint8Array, start: number): boolean {
  for (let i = start, e = start + CHUNK_AREA; i < e; i++) if (input[i] !== 0) return true;
  return false;
}

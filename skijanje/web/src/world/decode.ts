import type { MountainData } from '../shared/mountain-types';
import type { IMountain } from '../shared/contracts';

export type MountainRaw = IMountain['raw'];

export const FILES = ['visine', 'maske', 'bocno', 'drvece', 'stijene', 'daljina'] as const;
export type FileName = (typeof FILES)[number];
/** Raspakirani (gunzip) sadržaj binarnih datoteka. */
export type RawFiles = Record<FileName, Uint8Array>;
export type DecodeMeta = Pick<MountainData, 'cells' | 'size' | 'minHeight' | 'heightScale' | 'farCells' | 'farMinHeight' | 'farHeightScale'>;

/** Poravnat pogled na little-endian uint16; niz bajtova može početi na neparnoj adresi. */
function words(bytes: Uint8Array): Uint16Array {
  return new Uint16Array(bytes.slice().buffer);
}

/** Obrat predikcije r = v - lijevo - gore + gore-lijevo; tipizirano polje samo svodi na širinu tipa. */
function unpredict(a: Uint16Array | Uint8Array | Int16Array, offset: number, n: number): void {
  for (let j = 0, k = offset; j < n; j++) {
    let row = 0;
    for (let i = 0; i < n; i++, k++) {
      row += a[k]!;
      a[k] = row + (j > 0 ? a[k - n]! : 0);
    }
  }
}

function toHeights(bytes: Uint8Array, n: number, min: number, scale: number): Float32Array {
  const v = words(bytes);
  if (v.length !== n * n) throw new Error(`Neispravna mreža visina: ${v.length}`);
  unpredict(v, 0, n);
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = min + v[i]! * scale;
  return out;
}

/** Zapisi od 8 bajtova u x, z, vrsta, mjerilo, zakret, nijansa. */
function toItems(b: Uint8Array, size: number): Float32Array {
  const n = b.length >> 3;
  const out = new Float32Array(n * 6);
  for (let k = 0, p = 0, q = 0; k < n; k++, p += 8, q += 6) {
    out[q] = ((b[p]! | (b[p + 1]! << 8)) / 65535) * size - size / 2;
    out[q + 1] = ((b[p + 2]! | (b[p + 3]! << 8)) / 65535) * size - size / 2;
    out[q + 2] = b[p + 4]!;
    out[q + 3] = 0.5 + (b[p + 5]! / 255) * 1.5;
    out[q + 4] = (b[p + 6]! / 256) * Math.PI * 2;
    out[q + 5] = b[p + 7]! / 255;
  }
  return out;
}

export function decodeFiles(meta: DecodeMeta, f: RawFiles): MountainRaw {
  const n = meta.cells + 1;
  const nn = n * n;
  const masks = f.maske.slice();
  if (masks.length !== nn * 4) throw new Error(`Neispravne maske: ${masks.length}`);
  for (let p = 0; p < 4; p++) unpredict(masks, p * nn, n);
  const lateral = new Int16Array(words(f.bocno).buffer);
  unpredict(lateral, 0, n);
  return {
    heights: toHeights(f.visine, n, meta.minHeight, meta.heightScale),
    sdf: masks.slice(0, nn),
    ice: masks.slice(nn, nn * 2),
    rock: masks.slice(nn * 2, nn * 3),
    forest: masks.slice(nn * 3, nn * 4),
    lateral,
    far: toHeights(f.daljina, meta.farCells + 1, meta.farMinHeight, meta.farHeightScale),
    trees: toItems(f.drvece, meta.size),
    rocks: toItems(f.stijene, meta.size),
  };
}

/** Raspakira gzip; ako je poslužitelj već raspakirao sadržaj, vraća ga kakav jest. */
export async function gunzip(buf: ArrayBuffer): Promise<Uint8Array> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new Uint8Array(buf);
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodePacked(meta: DecodeMeta, packed: Record<FileName, ArrayBuffer>): Promise<MountainRaw> {
  const parts = await Promise.all(FILES.map((name) => gunzip(packed[name])));
  const files = Object.fromEntries(FILES.map((name, i) => [name, parts[i]])) as RawFiles;
  return decodeFiles(meta, files);
}

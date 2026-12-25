import { CHUNK_SIZE, CHUNK_VOLUME, blockIndex } from '../../shared';
import { unpack, type Vertex } from './format';
import { INPUT_SIZE } from './volume';

/** Pomoćni 3x3 ulaz za testove; koordinate su u odnosu na srednji chunk (-16..31). */
export class TestVolume {
  readonly input = new Uint8Array(INPUT_SIZE);

  static at(x: number, y: number, z: number): number {
    const cx = Math.floor(x / CHUNK_SIZE) + 1, cz = Math.floor(z / CHUNK_SIZE) + 1;
    return (cz * 3 + cx) * CHUNK_VOLUME + blockIndex(x - (cx - 1) * CHUNK_SIZE, y, z - (cz - 1) * CHUNK_SIZE);
  }

  get(x: number, y: number, z: number): number {
    return y < 0 || y > 63 ? 0 : this.input[TestVolume.at(x, y, z)]!;
  }

  set(x: number, y: number, z: number, id: number): this {
    this.input[TestVolume.at(x, y, z)] = id;
    return this;
  }

  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number): this {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
    return this;
  }
}

export type Quad = readonly [Vertex, Vertex, Vertex, Vertex];

export function quadsOf(data: Uint32Array): Quad[] {
  const out: Quad[] = [];
  for (let i = 0; i < data.length; i += 8) {
    const v = (k: number): Vertex => unpack(data[i + k * 2]!, data[i + k * 2 + 1]!);
    out.push([v(0), v(1), v(2), v(3)]);
  }
  return out;
}

/** Vektorska površina plohe: smjer je normala, duljina je površina. */
export function areaVector([a, b, c, d]: Quad): [number, number, number] {
  const p = [c.x - a.x, c.y - a.y, c.z - a.z] as const, q = [d.x - b.x, d.y - b.y, d.z - b.z] as const;
  return [(p[1] * q[2] - p[2] * q[1]) / 2, (p[2] * q[0] - p[0] * q[2]) / 2, (p[0] * q[1] - p[1] * q[0]) / 2];
}

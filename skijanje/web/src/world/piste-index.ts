import type { PisteHit } from '../shared/contracts';
import type { MountainData, PisteData } from '../shared/mountain-types';

const CELL = 48;

/**
 * Najbliža staza. Svaka ćelija od 48 m pamti samo dionice koje za neku njezinu točku mogu biti najbliže,
 * pa upit provjeri nekoliko dionica umjesto svih.
 */
export class PisteIndex {
  private readonly pistes: PisteData[];
  private readonly half: number;
  private readonly cells: number;
  private readonly start: Uint32Array;
  private readonly list: Uint16Array;
  /** x0, z0, w0, dx, dz, dw, 1/L², t0, dt, staza po dionici. */
  private readonly seg: Float64Array;

  constructor(data: MountainData) {
    this.pistes = data.pistes;
    this.half = data.size / 2;
    this.cells = Math.ceil(data.size / CELL);
    const seg: number[] = [];
    data.pistes.forEach((p, k) => {
      let total = 0;
      for (let i = 1; i < p.line.length; i++) total += Math.hypot(p.line[i]![0] - p.line[i - 1]![0], p.line[i]![1] - p.line[i - 1]![1]);
      let at = 0;
      for (let i = 1; i < p.line.length; i++) {
        const [x0, z0, w0] = p.line[i - 1]!, [x1, z1, w1] = p.line[i]!;
        const L = Math.hypot(x1 - x0, z1 - z0);
        seg.push(x0, z0, w0, x1 - x0, z1 - z0, w1 - w0, 1 / (L * L), at / total, L / total, k);
        at += L;
      }
    });
    this.seg = Float64Array.from(seg);
    const n = seg.length / 10;
    const score = new Float64Array(n);
    const list: number[] = [];
    this.start = new Uint32Array(this.cells * this.cells + 1);
    for (let j = 0, c = 0; j < this.cells; j++) {
      for (let i = 0; i < this.cells; i++, c++) {
        const x = (i + 0.5) * CELL - this.half, z = (j + 0.5) * CELL - this.half;
        let best = Infinity;
        for (let k = 0; k < n; k++) { score[k] = this.distance(k, x, z); best = Math.min(best, score[k]!); }
        // Udaljenost se unutar ćelije mijenja najviše za pola dijagonale na svaku stranu.
        const limit = best + CELL * Math.SQRT2 + 2;
        for (let k = 0; k < n; k++) if (score[k]! <= limit) list.push(k);
        this.start[c + 1] = list.length;
      }
    }
    this.list = Uint16Array.from(list);
  }

  private param(k: number, x: number, z: number): number {
    const s = this.seg, p = k * 10;
    const t = ((x - s[p]!) * s[p + 3]! + (z - s[p + 1]!) * s[p + 4]!) * s[p + 6]!;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  /** Udaljenost do ruba staze; negativno na stazi. */
  private distance(k: number, x: number, z: number): number {
    const s = this.seg, p = k * 10, t = this.param(k, x, z);
    const ex = x - s[p]! - t * s[p + 3]!, ez = z - s[p + 1]! - t * s[p + 4]!;
    return Math.sqrt(ex * ex + ez * ez) - (s[p + 2]! + t * s[p + 5]!) / 2;
  }

  query(x: number, z: number, out: PisteHit): PisteHit {
    const i = Math.min(this.cells - 1, Math.max(0, Math.floor((x + this.half) / CELL)));
    const j = Math.min(this.cells - 1, Math.max(0, Math.floor((z + this.half) / CELL)));
    const c = j * this.cells + i;
    let best = Infinity, hit = -1;
    for (let q = this.start[c]!; q < this.start[c + 1]!; q++) {
      const k = this.list[q]!, d = this.distance(k, x, z);
      if (d < best) { best = d; hit = k; }
    }
    if (hit < 0) { out.piste = null; out.t = 0; out.lateral = 0; out.distance = Infinity; return out; }
    const s = this.seg, p = hit * 10, t = this.param(hit, x, z);
    const ex = x - s[p]! - t * s[p + 3]!, ez = z - s[p + 1]! - t * s[p + 4]!;
    out.piste = this.pistes[s[p + 9]!]!;
    out.t = s[p + 7]! + t * s[p + 8]!;
    out.lateral = (ez * s[p + 3]! - ex * s[p + 4]!) * Math.sqrt(s[p + 6]!);
    out.distance = Math.max(0, best);
    return out;
  }
}

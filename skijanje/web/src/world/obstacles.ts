import type { Obstacle } from '../shared/contracts';
import type { MountainData, PropKind } from '../shared/mountain-types';
import type { MountainRaw } from './decode';

const CELL = 24;
const KINDS = ['tree', 'rock', 'prop', 'tower'] as const;

/** Polumjer debla i visina pri mjerilu 1, redom kao modeli u shared/modeli (velike, vitke, male smreke, ariši). */
const TREE_RADIUS = [0.42, 0.4, 0.32, 0.3, 0.25, 0.25, 0.32, 0.28];
const TREE_HEIGHT = [13, 12, 11, 10, 4.5, 3.2, 11, 9];
const ROCK_RADIUS = [0.45, 0.9, 1.8, 3.2];

/** Tlocrt kao krugovi [desno, natrag, polumjer] u osima predmeta, zatim visina. */
const PROPS: Partial<Record<PropKind, { circles: [number, number, number][]; height: number }>> = {
  hut: { circles: [[-2.2, 0, 3.4], [2.2, 0, 3.4]], height: 6 },
  restaurant: { circles: [[-5.5, 0, 5.4], [0, 0, 5.4], [5.5, 0, 5.4], [-4, -8, 4], [4, -8, 4]], height: 9 },
  patrolHut: { circles: [[0, 0, 2.8]], height: 4 },
  startHouse: { circles: [[0, 0, 2.7]], height: 4 },
  groomer: { circles: [[0, -2.2, 2.3], [0, 2.2, 2.3]], height: 3 },
  snowGun: { circles: [[0, 0, 0.7]], height: 3 },
  floodlight: { circles: [[0, 0, 0.25]], height: 12 },
  signBoard: { circles: [[0, 0, 0.8]], height: 2.5 },
  bench: { circles: [[0, 0, 0.9]], height: 1 },
  skiRack: { circles: [[0, 0, 1.1]], height: 1.2 },
  summitCross: { circles: [[0, 0, 0.7]], height: 6 },
  finishArch: { circles: [[-6.3, 0, 0.35], [6.3, 0, 0.35]], height: 5 },
  fence: { circles: [[-1, 0, 0.55], [0, 0, 0.55], [1, 0, 0.55]], height: 1.2 },
  liftBottomChair: { circles: [[0, -5, 0.8], [0, 5, 0.8]], height: 6 },
  liftTopChair: { circles: [[0, -5, 0.8], [0, 5, 0.8]], height: 6 },
  liftBottomGondola: { circles: [[-6, -7, 1], [6, -7, 1], [-6, 0, 1], [6, 0, 1], [-6, 7, 1], [6, 7, 1]], height: 8 },
  liftTopGondola: { circles: [[-6, -7, 1], [6, -7, 1], [-6, 0, 1], [6, 0, 1], [-6, 7, 1], [6, 7, 1]], height: 8 },
  liftBottomTbar: { circles: [[0, 0, 0.6]], height: 4 },
  liftTopTbar: { circles: [[0, 0, 0.6]], height: 4 },
};
/** Kuće u selu dijele vrstu `hut`, a veličinu im određuje oznaka modela. */
const HOUSE: [number, number, number][] = [[-4.5, 0, 5.6], [0, 0, 6], [4.5, 0, 5.6]];

/** Prostorna tablica prepreka s ćelijama od 24 m; upit ne alocira. */
export class ObstacleIndex {
  private readonly cells: number;
  private readonly half: number;
  private readonly start: Uint32Array;
  /** x, y, z, polumjer, visina, vrsta po prepreci, poredano po ćelijama. */
  private readonly items: Float32Array;
  private readonly reach: number;

  constructor(data: MountainData, raw: MountainRaw, ground: (x: number, z: number) => number) {
    this.half = data.size / 2;
    this.cells = Math.ceil(data.size / CELL);
    const list: number[] = [];
    const push = (x: number, z: number, r: number, h: number, kind: number, y = ground(x, z)): void => { list.push(x, y, z, r, h, kind); };
    for (let i = 0; i < raw.trees.length; i += 6) {
      const k = raw.trees[i + 2]!, s = raw.trees[i + 3]!;
      push(raw.trees[i]!, raw.trees[i + 1]!, Math.min(0.45, Math.max(0.2, (TREE_RADIUS[k] ?? 0.35) * s)), (TREE_HEIGHT[k] ?? 10) * s, 0);
    }
    for (let i = 0; i < raw.rocks.length; i += 6) {
      const r = (ROCK_RADIUS[raw.rocks[i + 2]!] ?? 0.9) * raw.rocks[i + 3]!;
      push(raw.rocks[i]!, raw.rocks[i + 1]!, r, r * 0.9, 1);
    }
    for (const p of data.props) {
      const shape = PROPS[p.kind];
      if (!shape) continue;
      const house = p.kind === 'hut' && (p.tag?.startsWith('house') ?? false);
      const c = Math.cos(p.heading), s = Math.sin(p.heading);
      for (const [u, v, r] of house ? HOUSE : shape.circles) {
        push(p.x + (u * c + v * s) * p.scale, p.z + (-u * s + v * c) * p.scale, r * p.scale, (house ? 12 : shape.height) * p.scale, 2, p.y);
      }
    }
    for (const l of data.lifts) for (const t of l.towers) push(t.x, t.z, l.kind === 'tbar' ? 0.35 : 0.7, t.height, 3, t.y);

    const n = list.length / 6;
    const cellOf = (k: number): number => this.axis(list[k * 6 + 2]!) * this.cells + this.axis(list[k * 6]!);
    this.start = new Uint32Array(this.cells * this.cells + 1);
    let reach = 0;
    for (let k = 0; k < n; k++) {
      const c = cellOf(k) + 1;
      this.start[c] = this.start[c]! + 1;
      reach = Math.max(reach, list[k * 6 + 3]!);
    }
    for (let c = 1; c < this.start.length; c++) this.start[c] = this.start[c]! + this.start[c - 1]!;
    const next = this.start.slice();
    this.items = new Float32Array(list.length);
    for (let k = 0; k < n; k++) {
      const c = cellOf(k), at = next[c]!;
      next[c] = at + 1;
      for (let q = 0; q < 6; q++) this.items[at * 6 + q] = list[k * 6 + q]!;
    }
    this.reach = reach;
  }

  private axis(v: number): number {
    return Math.min(this.cells - 1, Math.max(0, Math.floor((v + this.half) / CELL)));
  }

  query(x: number, z: number, radius: number, out: Obstacle[]): number {
    const R = radius + this.reach;
    const i0 = this.axis(x - R), i1 = this.axis(x + R), j0 = this.axis(z - R), j1 = this.axis(z + R);
    const it = this.items;
    let n = 0;
    for (let j = j0; j <= j1; j++) {
      const from = this.start[j * this.cells + i0]!, to = this.start[j * this.cells + i1 + 1]!;
      for (let k = from; k < to; k++) {
        const p = k * 6;
        const dx = it[p]! - x, dz = it[p + 2]! - z, r = it[p + 3]!;
        if (dx * dx + dz * dz > (radius + r) * (radius + r)) continue;
        let o = out[n];
        if (!o) { o = { x: 0, y: 0, z: 0, radius: 0, height: 0, kind: 'tree' }; out[n] = o; }
        o.x = it[p]!; o.y = it[p + 1]!; o.z = it[p + 2]!; o.radius = r; o.height = it[p + 4]!; o.kind = KINDS[it[p + 5]!]!;
        n++;
      }
    }
    return n;
  }
}

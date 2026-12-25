import { hash3 } from '../shared';
import { CellMemo } from './noise';

/** Raspored otoka: u velikoj mreži stoje prostrani otoci, a između njih arhipelag manjih. */
const GIANT_CELL = 150;
export const ISLE_CELL = 37;
const GIANT_JITTER = 25;
const MAX_GIANT_RADIUS = 45;
const ISLE_JITTER = 11;
const MAX_ISLE_RADIUS = 24;
const MIN_ISLE_RADIUS = 5;
/** Koliko daleko od sredine ćelije može sezati njezin otok. */
export const ISLE_REACH = ISLE_JITTER + MAX_ISLE_RADIUS;
const START_RADIUS = 41;
/** Najveći pomak obale zbog izobličenja koordinata; pretrage otoka moraju ga uračunati. */
export const MAX_WARP = 9;
/** Sitna nazubljenost obale u blokovima. */
export const MAX_JAG = 1.8;

export interface Island {
  /** Jedinstvena oznaka, ujedno seed za sve slučajne odluke o otoku. */
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly giant: boolean;
  /** Osnovna visina vrha. */
  readonly base: number;
  /** Koliko se obala uvlači (0..1 polumjera). */
  readonly lobe: number;
  /** Dubina trbuha u središtu. */
  readonly depth: number;
}

/** Početni otok uvijek stoji u ishodištu. */
export const isStart = (i: Island): boolean => i.giant && i.x === 0 && i.z === 0;

interface IsleSite {
  readonly x: number;
  readonly z: number;
  /** Željeni polumjer; stvarni ovisi o susjedima. */
  readonly want: number;
  readonly halfGap: number;
}

export class IslandMap {
  readonly giants = new CellMemo<Island | null>((i, j) => this.makeGiant(i, j));
  readonly isles = new CellMemo<Island | null>((i, j) => this.makeIsle(i, j));
  private readonly sites = new CellMemo<IsleSite>((i, j) => this.makeSite(i, j));
  private readonly nearby = new CellMemo<readonly Island[]>((i, j) => {
    const r = ISLE_CELL / 2;
    return this.within(i * ISLE_CELL - r, j * ISLE_CELL - r, i * ISLE_CELL + r, j * ISLE_CELL + r, MAX_WARP + MAX_JAG * 1.5);
  });

  constructor(
    private readonly seed: number,
    /** Blaga promjena visine arhipelaga, da susjedni otoci budu na sličnim razinama. */
    private readonly swell: (x: number, z: number) => number,
  ) {}

  private rnd(salt: number, i: number, j: number): number {
    return hash3(this.seed, i, salt, j) / 4294967296;
  }

  private makeGiant(i: number, j: number): Island | null {
    const start = i === 0 && j === 0;
    if (!start && this.rnd(1, i, j) > 0.88) return null;
    const x = start ? 0 : i * GIANT_CELL + Math.round((this.rnd(2, i, j) * 2 - 1) * GIANT_JITTER);
    const z = start ? 0 : j * GIANT_CELL + Math.round((this.rnd(3, i, j) * 2 - 1) * GIANT_JITTER);
    const r = start ? START_RADIUS : 30 + this.rnd(4, i, j) * (MAX_GIANT_RADIUS - 30);
    return this.build(x, z, r, true, start ? 0.16 : 0.2 + this.rnd(5, i, j) * 0.2);
  }

  private makeSite(i: number, j: number): IsleSite {
    const k = this.rnd(8, i, j);
    return {
      x: i * ISLE_CELL + Math.round((this.rnd(6, i, j) * 2 - 1) * ISLE_JITTER),
      z: j * ISLE_CELL + Math.round((this.rnd(7, i, j) * 2 - 1) * ISLE_JITTER),
      want: 8 + k * k * 6 + this.rnd(9, i, j) * (MAX_ISLE_RADIUS - 14),
      halfGap: 2.5 + this.rnd(10, i, j) * 2.5,
    };
  }

  /**
   * Susjedni otoci dijele razmak razmjerno željenoj veličini, pa se nikada ne preklapaju,
   * a između njih gotovo uvijek ostaje premostiva praznina.
   */
  private makeIsle(i: number, j: number): Island | null {
    const s = this.sites.get(i, j);
    let r = s.want;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        if (a === 0 && b === 0) continue;
        const n = this.sites.get(i + a, j + b);
        const d = Math.hypot(n.x - s.x, n.z - s.z);
        r = Math.min(r, (d * s.want) / (s.want + n.want) - (s.halfGap + n.halfGap) / 2);
      }
    const gi = Math.round(s.x / GIANT_CELL);
    const gj = Math.round(s.z / GIANT_CELL);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const g = this.giants.get(gi + a, gj + b);
        if (g) r = Math.min(r, Math.hypot(g.x - s.x, g.z - s.z) - g.r - s.halfGap * 2);
      }
    if (r < MIN_ISLE_RADIUS) return null;
    return this.build(s.x, s.z, r, false, 0.1 + this.rnd(11, i, j) * 0.2);
  }

  private build(x: number, z: number, r: number, giant: boolean, lobe: number): Island {
    const id = hash3(this.seed, x, 12, z);
    const a = hash3(id, 1, 0, 0) / 4294967296;
    const b = hash3(id, 2, 0, 0) / 4294967296;
    const base = Math.round(32 + this.swell(x, z) * 5 + (a * 2 - 1) * (giant ? 1.5 : 4));
    const depth = Math.min(base - 8, 3 + r * (0.55 + b * 0.4));
    return { id, x, z, r, giant, base, lobe, depth };
  }

  /** Otoci koji mogu zahvatiti pravokutnik proširen za margin. */
  within(x0: number, z0: number, x1: number, z1: number, margin: number): Island[] {
    const out: Island[] = [];
    this.collect(this.giants, GIANT_CELL, GIANT_JITTER + MAX_GIANT_RADIUS + margin, x0, z0, x1, z1, margin, out);
    this.collect(this.isles, ISLE_CELL, ISLE_REACH + margin, x0, z0, x1, z1, margin, out);
    return out;
  }

  private collect(
    from: CellMemo<Island | null>, cell: number, reach: number,
    x0: number, z0: number, x1: number, z1: number, margin: number, out: Island[],
  ): void {
    for (let i = Math.round((x0 - reach) / cell); i <= Math.round((x1 + reach) / cell); i++)
      for (let j = Math.round((z0 - reach) / cell); j <= Math.round((z1 + reach) / cell); j++) {
        const s = from.get(i, j);
        if (!s) continue;
        const dx = Math.max(x0 - s.x, 0, s.x - x1);
        const dz = Math.max(z0 - s.z, 0, s.z - z1);
        if (Math.hypot(dx, dz) <= s.r + margin) out.push(s);
      }
  }

  /** Mogući otoci za jednu točku; kratak zapamćeni popis. */
  near(x: number, z: number): readonly Island[] {
    return this.nearby.get(Math.round(x / ISLE_CELL), Math.round(z / ISLE_CELL));
  }
}

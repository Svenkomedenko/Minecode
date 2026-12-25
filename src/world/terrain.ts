import {
  B, BEACON_RADIUS, BIOMES, hash3, mulberry32, type BiomeId, type BlockId, type Vec3,
} from '../shared';
import { isStart, IslandMap, MAX_JAG, MAX_WARP, type Island } from './islands';
import { CellMemo, lerp, Noise, smooth } from './noise';

/** Mreža svjetionika; ćelije su centrirane, pa je ishodište u sredini prve. */
const BEACON_CELL = 88;
/** Polumjer zaravnatog podesta i kruga u kojem se teren na njega spušta. */
export const PLATFORM_RADIUS = 3.4;
const PLATFORM_BLEND = 8;
/** Pojas oko vode u kojem je tlo barem na razini jezera. */
const BANK = 4;
const LAKE_BLEND = 9;
/** Obala uz vodu ne smije biti bliže rubu otoka. */
const LAKE_RIM = 5;
const MAX_TOP = 46;
/** Početna točka traži se do 24 bloka od ishodišta. */
const START_SEARCH = 24;
/** Oko početne točke nema ulaza u špilje. */
const START_CLEAR = 13;
const FAR = 1e6;

export interface Beacon {
  /** Stupac svjetionika. */
  readonly x: number;
  readonly z: number;
  /** Razina podesta (gornji čvrsti blok). */
  readonly ground: number;
  /** Visina stupa ispod svjetionika. */
  readonly pillar: number;
}

interface Lake {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  /** Razina najvišeg bloka vode. */
  readonly level: number;
}

/** Opis jednog stupca. Objekt se ponovno koristi, zato su polja promjenjiva. */
export class Column {
  island: Island | null = null;
  /** Udaljenost od ruba otoka u blokovima. */
  rim = 0;
  /** Najviši čvrsti blok (ispod vode: dno jezera) prije špilja. */
  top = -1;
  bottom = 0;
  biome: BiomeId = 0;
  /** Udaljenost od ruba vode; negativno = voda. */
  lake = FAR;
  /** Razina vode ili -1. */
  water = -1;
  beaconDist = FAR;
}

export interface StartPlan {
  readonly spawn: Vec3;
  /** Stabla koja sigurno rastu blizu početne točke. */
  readonly trees: readonly { readonly x: number; readonly z: number }[];
}

/** Matematički opis svijeta: sve su metode čiste funkcije seeda i koordinata. */
export class Terrain {
  readonly islands: IslandMap;
  private readonly shape: Noise;
  private readonly detail: Noise;
  private readonly caveA: Noise;
  private readonly caveB: Noise;
  private readonly lakes = new Map<number, readonly Lake[]>();
  private readonly beacons = new CellMemo<Beacon | null>((i, j) => this.makeBeacon(i, j));
  private readonly beaconsNear = new CellMemo<readonly Beacon[]>((i, j) => this.collectBeacons(i * 16 + 8, j * 16 + 8, BEACON_RADIUS + 16));
  private startPlan: StartPlan | null = null;

  constructor(readonly seed: number) {
    this.shape = new Noise(hash3(seed, 1, 101, 1));
    this.detail = new Noise(hash3(seed, 2, 101, 2));
    this.caveA = new Noise(hash3(seed, 3, 101, 3));
    this.caveB = new Noise(hash3(seed, 4, 101, 4));
    this.islands = new IslandMap(seed, (x, z) => this.shape.at2(x / 170 + 9.3, z / 170 + 4.7));
  }

  // -------------------------------------------------------------- Biomi

  /** Toplina kraja: hladno su Injske visine, toplo Žarni gaj; početak je uvijek umjeren. */
  private heat(x: number, z: number): number {
    const h = this.shape.at2(x / 210 + 0.37, z / 210 + 0.71) + 0.35 * this.shape.at2(x / 70 + 5.1, z / 70 + 2.3);
    return h * smooth((Math.hypot(x, z) - 30) / 60);
  }

  biomeAt(x: number, z: number): BiomeId {
    return this.classify(this.heat(x, z), x, z);
  }

  private classify(heat: number, x: number, z: number): BiomeId {
    // Sitno raspršenje zamućuje granicu umjesto oštre crte.
    const h = heat + this.detail.at2(x / 6 + 0.5, z / 6 + 0.5) * 0.05 + (hash3(this.seed, x, 21, z) / 4294967296 - 0.5) * 0.05;
    return h > 0.13 ? 1 : h < -0.13 ? 2 : 0;
  }

  // -------------------------------------------------------------- Stupac

  /** Oblik otoka i reljef, bez jezera i svjetionika. */
  private land(x: number, z: number, out: Column): void {
    const { shape, detail } = this;
    out.island = null;
    out.rim = 0;
    out.top = -1;
    out.bottom = 0;
    out.lake = FAR;
    out.water = -1;
    out.beaconDist = FAR;

    // Isto izobličenje vrijedi za sve otoke, pa razmak među njima ostaje sačuvan.
    // Oko ishodišta je slabije, da početni otok sigurno primi svjetionik, jezero i početnu točku.
    const warp = 3 + (MAX_WARP - 3) * smooth(Math.sqrt(x * x + z * z) / 80);
    const u = x + shape.at2(x / 38 + 3.1, z / 38 + 7.7) * warp;
    const v = z + shape.at2(x / 38 + 60.4, z / 38 + 21.9) * warp;
    let island: Island | null = null;
    let rim = 0;
    const jag = (detail.at2(x / 8 + 0.3, z / 8 + 0.6) + 0.5 * detail.at2(x / 3.7 + 0.8, z / 3.7 + 0.1)) * MAX_JAG;
    const near = this.islands.near(x, z);
    for (let i = 0; i < near.length; i++) {
      const s = near[i]!;
      const dx = u - s.x;
      const dz = v - s.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= s.r + MAX_JAG * 1.5) continue;
      const k = 2.2 / (d + 1);
      const wave = 0.5 + 0.8 * detail.at2(dx * k + (s.id & 127) + 0.5, dz * k + ((s.id >> 7) & 127) + 0.5);
      const e = s.r * (1 - s.lobe * Math.min(1, Math.max(0, wave))) - d + jag;
      if (e > rim) {
        rim = e;
        island = s;
      }
    }
    const heat = this.heat(x, z);
    out.biome = this.classify(heat, x, z);
    if (!island || rim <= 0.3) return;

    const size = Math.min(1, island.r / 26);
    const frost = smooth((-heat - 0.06) / 0.16);
    const ember = smooth((heat - 0.06) / 0.16);
    const ridge = Math.max(0, 1 - Math.abs(shape.at2(x / 31 + 11.5, z / 31 + 13.2)) * 2.4);
    const terrace = shape.at2(x / 27 + 31.4, z / 27 + 17.8) * 2.4;
    const step = Math.floor(terrace);
    let top = island.base - 3.4 * (1 - smooth(rim / 8))
      + shape.at2(x / 36 + 0.9, z / 36 + 0.2) * 5 * size
      + detail.at2(x / 13 + 0.1, z / 13 + 0.8) * 1.5
      + frost * ridge * ridge * 13 * size * smooth(rim / 14);
    // Terase Žarnoga gaja: ravne police s kratkim strmim prijelazom.
    if (ember > 0) top += ember * size * 3.2 * (step + smooth((terrace - step - 0.7) / 0.3));
    top = Math.min(MAX_TOP, Math.round(top));

    const f = Math.min(1, rim / (island.r * 0.8));
    const belly = 1.5 + island.depth * Math.pow(f, 0.7) * (0.78 + 0.5 * shape.at2(x / 15 + 40.2, z / 15 + 8.4));
    const spire = Math.max(0, detail.at2(x / 7 + 70.7, z / 7 + 33.1) - 0.22) * 15 * smooth(rim / 9);
    out.island = island;
    out.rim = rim;
    out.top = top;
    // Eksponencijalno zbijanje: duboki trbusi se zaoble umjesto da ih dno svijeta odreže.
    const room = island.base - 4;
    out.bottom = Math.min(top, Math.round(island.base - 3 - room * (1 - Math.exp((-1.3 * (belly + spire)) / room))));
  }

  /** Reljef s jezerima, ali bez svjetionika (na njemu se svjetionici tek smještaju). */
  private withLakes(x: number, z: number, out: Column): void {
    this.land(x, z, out);
    const island = out.island;
    if (!island) return;
    const lakes = this.lakesOf(island);
    for (let i = 0; i < lakes.length; i++) {
      const l = lakes[i]!;
      const d = Math.hypot(x - l.x, z - l.z);
      if (d > l.r + LAKE_BLEND + 3) continue;
      const g = Math.max(d - l.r + this.detail.at2(x / 9 + 12.3, z / 9 + 55.1) * 2.2, LAKE_RIM - out.rim);
      if (g >= LAKE_BLEND) continue;
      out.lake = g;
      if (g < 0) {
        out.water = l.level;
        out.top = l.level - 1 - Math.min(3, Math.floor(-g * 0.7));
        out.bottom = Math.max(1, Math.min(out.bottom, out.top - 4));
      } else {
        out.top = Math.round(lerp(l.level, out.top, smooth((g - 1) / (LAKE_BLEND - 1))));
        if (g < BANK) out.top = Math.max(l.level, out.top);
        out.bottom = Math.min(out.bottom, out.top);
      }
      return;
    }
  }

  /** Potpun opis stupca, zapisan u `out`. */
  column(x: number, z: number, out: Column): void {
    this.withLakes(x, z, out);
    const list = this.beaconsNear.get(Math.floor(x / 16), Math.floor(z / 16));
    for (let i = 0; i < list.length; i++) {
      const b = list[i]!;
      const d = Math.hypot(x - b.x, z - b.z);
      if (d >= out.beaconDist) continue;
      out.beaconDist = d;
      // Obala i dno jezera ne smiju se mijenjati, inače bi voda ostala bez zida.
      if (d >= PLATFORM_BLEND || !out.island || out.lake < BANK) continue;
      out.top = Math.round(lerp(b.ground, out.top, smooth((d - PLATFORM_RADIUS) / (PLATFORM_BLEND - PLATFORM_RADIUS))));
      out.bottom = Math.max(1, Math.min(out.bottom, out.top - 4));
    }
  }

  isWithered(c: Column): boolean {
    return c.beaconDist <= BEACON_RADIUS;
  }

  // -------------------------------------------------------------- Raslinje

  /** 0..1 gustoća šume. */
  forest(x: number, z: number): number {
    return Math.max(0, this.shape.at2(x / 45 + 22.2, z / 45 + 66.6));
  }

  /** Vjerojatnost biljke na površini; biljke rastu u skupinama. */
  meadow(x: number, z: number): number {
    return 0.06 + Math.max(0, this.detail.at2(x / 10 + 81.4, z / 10 + 18.9)) * 0.75;
  }

  hasIce(x: number, z: number): boolean {
    return this.detail.at2(x / 8 + 44.4, z / 8 + 11.1) < 0.3;
  }

  // -------------------------------------------------------------- Jezera

  private lakesOf(island: Island): readonly Lake[] {
    let l = this.lakes.get(island.id);
    if (!l) {
      if (this.lakes.size > 1024) this.lakes.clear();
      this.lakes.set(island.id, (l = this.makeLakes(island)));
    }
    return l;
  }

  private makeLakes(island: Island): readonly Lake[] {
    if (island.r < 17) return [];
    const rng = mulberry32(hash3(island.id, 3, 0, 0));
    const c = new Column();
    const out: Lake[] = [];
    const start = isStart(island);
    const wanted = start ? 1 : island.giant ? 1 + Math.floor(rng() * 2.5) : rng() < 0.55 ? 1 : 0;
    // Jezero početnog otoka stoji bočno od pravca svjetionik - početna točka.
    const side = this.startAngle() + Math.PI / 2;
    for (let tries = 0; tries < 24 && out.length < wanted; tries++) {
      const r = start ? 7 + rng() : Math.min(4.5 + rng() * 5, island.r * 0.28);
      const a = start ? side + (rng() - 0.5) * (0.4 + tries * 0.03) : rng() * Math.PI * 2;
      const d = start ? 21 - tries * 0.3 : rng() * (island.r * 0.8 - r - LAKE_RIM);
      const x = Math.round(island.x + Math.cos(a) * d);
      const z = Math.round(island.z + Math.sin(a) * d);
      this.land(x, z, c);
      if (c.island !== island || c.rim < r + LAKE_RIM) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + LAKE_BLEND * 2 + 6)) continue;
      out.push({ x, z, r, level: Math.min(c.top, island.base + 3) });
    }
    return out;
  }

  // -------------------------------------------------------------- Svjetionici

  private startAngle(): number {
    return (hash3(this.seed, 0, 31, 0) / 4294967296) * Math.PI * 2;
  }

  private makeBeacon(i: number, j: number): Beacon | null {
    const first = i === 0 && j === 0;
    const h = hash3(this.seed, i, 32, j);
    if (!first && h % 100 >= 62) return null;
    const half = BEACON_CELL / 2;
    const cx = i * BEACON_CELL;
    const cz = j * BEACON_CELL;
    let host: Island | null = null;
    if (first) host = this.islands.giants.get(0, 0);
    else
      for (const s of this.islands.within(cx - half, cz - half, cx + half, cz + half, 0))
        if (Math.abs(s.x - cx) < half && Math.abs(s.z - cz) < half && !isStart(s) && s.r >= 11 && (!host || s.r > host.r)) host = s;
    if (!host) return null;

    const rng = mulberry32(h);
    const c = new Column();
    let best: Beacon | null = null;
    let bestScore = Infinity;
    for (let t = 0; t < 20; t++) {
      const a = first ? this.startAngle() + (rng() - 0.5) * (0.4 + t * 0.03) : rng() * Math.PI * 2;
      const d = first ? 28 - t * 0.4 : host.r * (0.1 + rng() * 0.45);
      const x = Math.round(host.x + Math.cos(a) * d);
      const z = Math.round(host.z + Math.sin(a) * d);
      if (Math.abs(x - cx) >= half || Math.abs(z - cz) >= half) continue;
      this.withLakes(x, z, c);
      if (c.island !== host || c.rim < 6 || c.lake < LAKE_BLEND) continue;
      const ground = c.top;
      let rough = 0;
      for (let k = 0; k < 8; k++) {
        this.withLakes(x + Math.round(Math.cos(k * Math.PI / 4) * 5), z + Math.round(Math.sin(k * Math.PI / 4) * 5), c);
        rough += c.island === host ? Math.abs(c.top - ground) + (c.lake < 3 ? 50 : 0) : 50;
      }
      if (rough < bestScore) {
        bestScore = rough;
        best = { x, z, ground, pillar: 3 + ((h >>> 8) & 1) };
      }
    }
    return bestScore < 50 ? best : null;
  }

  /** Svjetionici čiji je stupac unutar polumjera. */
  collectBeacons(x: number, z: number, radius: number): Beacon[] {
    const out: Beacon[] = [];
    for (let i = Math.round((x - radius) / BEACON_CELL); i <= Math.round((x + radius) / BEACON_CELL); i++)
      for (let j = Math.round((z - radius) / BEACON_CELL); j <= Math.round((z + radius) / BEACON_CELL); j++) {
        const b = this.beacons.get(i, j);
        if (b && Math.hypot(b.x - x, b.z - z) <= radius) out.push(b);
      }
    return out;
  }

  // -------------------------------------------------------------- Špilje

  /** Najmanja debljina tla iznad špilje; nula znači da ondje smije nastati ulaz. */
  roof(x: number, z: number, c: Column): number {
    if (c.rim < 5 || c.lake < LAKE_BLEND || c.beaconDist < PLATFORM_BLEND || this.nearSpawn(x, z, START_CLEAR)) return 5;
    return this.shape.at2(x / 17 + 80.6, z / 17 + 90.2) > 0.3 ? 0 : 4;
  }

  /** Koliko je točka duboko u tunelu: ispod 1 je prazno, malo iznad 1 je stijenka. */
  caveField(x: number, y: number, z: number): number {
    const a = this.caveA.at3(x / 23 + 0.13, y / 13 + 0.41, z / 23 + 0.77);
    const w = 0.0105;
    if (a * a > w * 2) return 2;
    const b = this.caveB.at3(x / 23 + 0.59, y / 13 + 0.17, z / 23 + 0.31);
    return (a * a + b * b) / w;
  }

  isCarved(x: number, y: number, z: number, c: Column, roof: number): boolean {
    if (!c.island || c.island.r < 13 || c.top - y < roof || y < 2) return false;
    if (c.lake < LAKE_BLEND && y > c.top - 5) return false;
    // Dno otoka ostaje zatvoreno, osim uz rub gdje se tunel smije otvoriti prema boku.
    if (c.rim > 11 && y < c.bottom + 3) return false;
    return this.caveField(x, y, z) < 1;
  }

  // -------------------------------------------------------------- Početak

  private nearSpawn(x: number, z: number, r: number): boolean {
    const reach = START_SEARCH + r + 1;
    if (Math.abs(x) > reach || Math.abs(z) > reach) return false;
    const s = this.start().spawn;
    return Math.hypot(x + 0.5 - s.x, z + 0.5 - s.z) < r;
  }

  /** Smije li u stupcu rasti obična biljka ili stablo s obzirom na početnu točku. */
  clearOfSpawn(x: number, z: number, r: number): boolean {
    return !this.nearSpawn(x, z, r);
  }

  start(): StartPlan {
    return (this.startPlan ??= this.makeStart());
  }

  private makeStart(): StartPlan {
    const c = new Column();
    const a = this.startAngle() + Math.PI;
    const tx = Math.cos(a) * 13;
    const tz = Math.sin(a) * 13;
    let best = { x: 0, z: 0, top: 0 };
    let bestScore = Infinity;
    for (let x = -START_SEARCH; x <= START_SEARCH; x += 2)
      for (let z = -START_SEARCH; z <= START_SEARCH; z += 2) {
        this.column(x, z, c);
        if (!c.island || c.lake < 3 || c.beaconDist < BEACON_RADIUS + 3 || c.beaconDist > 44) continue;
        const top = c.top;
        let rough = 0;
        for (let k = 0; k < 4; k++) {
          this.column(x + (k === 0 ? 2 : k === 1 ? -2 : 0), z + (k === 2 ? 2 : k === 3 ? -2 : 0), c);
          rough += c.island ? Math.abs(c.top - top) : 20;
        }
        const score = Math.hypot(x - tx, z - tz) + rough * 3;
        if (score < bestScore) {
          bestScore = score;
          best = { x, z, top };
        }
      }
    const trees: { x: number; z: number }[] = [];
    for (let k = 0; k < 48 && trees.length < 2; k++) {
      const t = (hash3(this.seed, k, 33, 0) / 4294967296) * Math.PI * 2;
      const d = 9 + (k % 4);
      const x = Math.round(best.x + Math.cos(t) * d);
      const z = Math.round(best.z + Math.sin(t) * d);
      this.column(x, z, c);
      if (!c.island || c.rim < 3 || c.lake < 3 || this.isWithered(c) || Math.abs(c.top - best.top) > 3) continue;
      if (trees.every((o) => Math.hypot(o.x - x, o.z - z) > 7)) trees.push({ x, z });
    }
    return { spawn: { x: best.x + 0.5, y: best.top + 1, z: best.z + 0.5 }, trees };
  }

  /** Blok neprobušenog tla u stupcu, prije ruda i građevina. */
  soil(x: number, y: number, z: number, c: Column): BlockId {
    const depth = c.top - y;
    if (c.lake < 0) return depth < 2 ? B.CLOUD_CLAY : depth < 4 ? B.LOAM : B.STORMSTONE;
    const sandy = c.lake < 2.2 && c.biome !== 2;
    if (sandy && depth < 2) return B.GLASS_SAND;
    if (depth === 0) return this.isWithered(c) ? B.WITHERED : BIOMES[c.biome].surface;
    const n = hash3(this.seed, x, 41, z);
    if (depth < 3 + (n & 1)) return B.LOAM;
    // Granica dubinca blago valovi da slojevi ne budu ravni.
    return depth > 11 + this.detail.at2(x / 11 + 0.4, z / 11 + 0.2) * 5 + ((n >> 1) & 1) ? B.DEEPSTONE : B.STORMSTONE;
  }
}


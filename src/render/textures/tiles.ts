import type { TextureKey } from '../../shared';
import { PALETTE } from '../../shared';
import { SIZE, Tile, blotches, facets, mix, rgb, smooth, spiral, wind, type Rgb } from './paint';

const P = {
  ink: rgb(PALETTE.ink), storm: rgb(PALETTE.storm), slate: rgb(PALETTE.slate), mist: rgb(PALETTE.mist),
  cream: rgb(PALETTE.cream), teal: rgb(PALETTE.teal), amber: rgb(PALETTE.amber), coral: rgb(PALETTE.coral),
  frost: rgb(PALETTE.frost), violet: rgb(PALETTE.violet),
};
const H = SIZE / 2;
const TAU = Math.PI * 2;
const ramp = (...hex: string[]): Rgb[] => hex.map(rgb);
const tri = (v: number): number => Math.abs((((v % 1) + 1) % 1) * 2 - 1);

// ---------------------------------------------------------------- Kamen i tlo

function stone(seed: number, tones: readonly Rgb[], cells: number, crack: Rgb): Tile {
  const f = facets(seed, cells), w = wind(seed + 5, 2, 6, 0.5);
  const t = new Tile(seed).tones(tones, (x, y) => {
    const c = f(x, y);
    return 0.2 + c.id * 0.32 + w(x, y) * 0.5 - (c.dx + c.dy) * 0.16;
  }, 0.4);
  return t.blend(crack, (x, y) => (1 - smooth(0.1, 1.1, f(x, y).edge)) * 0.55 * smooth(0.3, 0.6, w(y, x)));
}

const stormstone = (): Tile => stone(11, ramp('#474d70', '#555c80', '#646b91', '#7880a4'), 6, rgb('#353a5a'));
const deepstone = (): Tile => stone(23, ramp('#2a2d48', '#343854', '#404565', '#4f5478'), 5, rgb('#1d1f36'));

function loam(seed = 31): Tile {
  const w = wind(seed, 2, 5, 1.1), b = blotches(seed + 2, 4);
  const t = new Tile(seed).tones(ramp('#5c3a3c', '#6d4643', '#7e534c', '#916459'), (x, y) => w(x, y) * 0.75 + b(x, y) * 0.35 - 0.05);
  const r = t.rng;
  for (let i = 0; i < 5; i++) {
    const x = r() * SIZE, y = r() * SIZE, l = 4 + r() * 5;
    t.stroke([x, y, x + l * 0.6, y + l * 0.25, x + l, y + l * 0.9], { width: 1.3, color: rgb('#a87a66'), alpha: 0.5, taper: 1 });
  }
  for (let i = 0; i < 3; i++) t.blob(r() * SIZE, r() * SIZE, 2.2, 1.5, rgb('#4b2f36'), 0.6);
  return t;
}

/** Mahovina odozgo: vlati počešljane vjetrom u istom smjeru kao potezi na svim pločicama. */
function mossTop(seed: number, tones: readonly Rgb[], tip: Rgb): Tile {
  const b = blotches(seed + 4, 3);
  const t = new Tile(seed).tones(tones.slice(0, 3), (x, y) => b(x, y) * 0.9 + 0.05);
  const r = t.rng;
  // Gusti kratki potezi, od tamnih prema svijetlima, da podloga djeluje rastresito, a ne kao voda.
  for (let i = 0; i < 74; i++) {
    const x = r() * SIZE, y = r() * SIZE, l = 2.4 + r() * 3.2, a = 0.55 + r() * 0.75;
    const k = i / 74;
    t.stroke([x, y, x + Math.cos(a + 0.25) * l * 0.6, y + Math.sin(a + 0.25) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l], {
      width: 1.9, color: k < 0.3 ? tones[0]! : k < 0.6 ? tones[1]! : k < 0.86 ? tones[3]! : tip, alpha: k < 0.6 ? 0.6 : 0.55, taper: 1,
    });
  }
  return t;
}

/** Bočna strana: mahovina visi preko zemlje u dugim zaobljenim zavjesama. */
function mossSide(seed: number, tones: readonly Rgb[], tip: Rgb): Tile {
  const t = loam();
  const w = wind(seed, 2, 6, 1.3);
  // Plašt mahovine prekriva gotovo cijeli bok, a zemlja proviruje samo između dugih resa.
  const lobes: readonly [number, number, number][] = [[2, 7, 11], [10.5, 6, 16], [19, 6.5, 9], [27, 5.5, 19]];
  const hang = (x: number): number => {
    let y = 13;
    for (const [cx, w, d] of lobes) {
      const dx = (x - cx - SIZE * Math.round((x - cx) / SIZE)) / w;
      if (Math.abs(dx) < 1) y = Math.max(y, 11.5 + d * Math.sqrt(1 - dx * dx));
    }
    return y;
  };
  t.blend(rgb('#3c2530'), (x, y) => (1 - smooth(hang(x), hang(x) + 4.5, y)) * 0.75);
  const moss = new Tile(seed).tones(tones, (x, y) => w(x, y) * 0.6 + 0.4 - (y / SIZE) * 0.5);
  const px = moss.toPixels();
  t.each((x, y, i) => {
    const p = (i / 3) * 4, c: Rgb = [px[p]!, px[p + 1]!, px[p + 2]!];
    return mix(t.at(i), c, 1 - smooth(hang(x) - 0.7, hang(x) + 0.7, y));
  });
  t.blend(tip, (x, y) => (1 - smooth(0.4, 1.5, Math.abs(y - hang(x) + 1.2))) * 0.55);
  return t;
}

const TEAL = ramp('#1e8580', '#28a093', '#35b8a3', '#5acdb0');
const AMBER = ramp('#b5642c', '#cf7c31', '#e2963d', '#f0b45c');
const FROST = ramp('#8dbfd6', '#a5d3e3', '#bfe6ef', '#dcf4f6');

/** Ugaslo tlo: iste vlati kao mahovina, ali pepeljaste, s rijetkim pukotinama. */
function withered(seed: number): Tile {
  const t = mossTop(seed, ramp('#66636e', '#75727d', '#85828a', '#99969c'), rgb('#aeabaf'));
  const crack = rgb('#474454');
  t.stroke([3, 5, 9, 9, 12, 16, 19, 18], { width: 1.7, color: crack, taper: 0.8 });
  t.stroke([12, 16, 9, 22, 11, 27], { width: 1.4, color: crack, taper: 0.8 });
  return t.stroke([23, 27, 27, 22, 32, 23, 36, 19], { width: 1.5, color: crack, taper: 0.8 });
}

function glassSand(): Tile {
  const b = blotches(43, 2);
  const t = new Tile(41).tones(ramp('#d3b9a6', '#e0cab5', '#ead9c6', '#f5e9da'), (x, y) => {
    const ripple = Math.sin(((x + y * 2) / SIZE) * TAU * 2 + b(x, y) * 4) * 0.5 + 0.5;
    return ripple * 0.7 + b(x, y) * 0.3;
  });
  const r = t.rng;
  for (let i = 0; i < 6; i++) {
    const x = r() * SIZE, y = r() * SIZE;
    t.stroke([x, y, x + 2.4, y - 2.4], { width: 1.2, color: i % 2 ? P.frost : P.cream, alpha: 0.85, taper: 1 });
  }
  return t;
}

function cloudClay(): Tile {
  const b = blotches(47, 2);
  const t = new Tile(47).tones(ramp('#ad98bf', '#bda9cd', '#cdbcda', '#dfd2e8'), (x, y) => b(x, y) * 0.9 + 0.05);
  const curls: [number, number, number][] = [[9, 10, 6], [25, 22, 6.5], [23, 4, 3.6], [7, 26, 3.8]];
  for (const [x, y, r] of curls)
    t.stroke(spiral(x, y, 0.6, r, 1.35, x), { width: 1.5, color: rgb('#eee5f4'), alpha: 0.6, taper: 0.5 })
      .stroke(spiral(x + 0.9, y + 1.1, 0.6, r, 1.35, x), { width: 1.1, color: rgb('#9682ab'), alpha: 0.4, taper: 0.5 });
  return t;
}

function ice(): Tile {
  const f = facets(53, 5), w = wind(55, 1, 4, 0.5);
  return new Tile(53)
    .tones(ramp('#86c4e0', '#9bd4ea', '#b2e2f2', '#d3f2f8'), (x, y) => w(x, y) * 0.55 + f(x, y).id * 0.35 - f(x, y).dx * 0.12)
    .blend(rgb('#ecfbfd'), (x, y) => (1 - smooth(0.2, 0.9, f(x, y).edge)) * 0.75);
}

// ---------------------------------------------------------------- Drvo i lišće

function trunkWind(): Tile {
  const w = blotches(61, 4);
  // Kora se uvija oko debla, zato pruge teku ukoso.
  return new Tile(61)
    .tones(ramp('#6a5069', '#7f627c', '#937690', '#ac90a6'), (x, y) => tri(((x + y) / SIZE) * 3 + w(x, y) * 0.5) * 0.75 + w(y, x) * 0.3)
    .blend(rgb('#54405a'), (x, y) => (1 - smooth(0.05, 0.22, tri(((x + y) / SIZE) * 3 + w(x, y) * 0.5))) * 0.7);
}

function trunkEmber(): Tile {
  const w = blotches(67, 3);
  const line = (x: number, y: number): number => tri((x / SIZE) * 3 + (w(x, y) - 0.5) * 1.4);
  return new Tile(67)
    .tones(ramp('#3b2230', '#4b2b38', '#5e3743', '#74464c'), (x, y) => line(x, y) * 0.8 + w(y, x) * 0.25)
    .blend(rgb('#d2593a'), (x, y) => (1 - smooth(0.04, 0.16, line(x, y))) * smooth(0.45, 0.65, blotches(69, 3)(x, y)) * 0.95);
}

function trunkFrost(): Tile {
  const w = blotches(71, 3);
  const band = (x: number, y: number): number => tri((y / SIZE) * 3 + tri((x / SIZE) * 2) * 0.55);
  return new Tile(71)
    .tones(ramp('#748bb0', '#879ec0', '#9bb0ce', '#b6c9df'), (x, y) => band(x, y) * 0.55 + w(x, y) * 0.45)
    .blend(rgb('#dbeaf4'), (x, y) => smooth(0.84, 0.95, band(x, y)) * 0.7)
    .blend(rgb('#5f7499'), (x, y) => (1 - smooth(0.05, 0.16, band(x, y))) * 0.5);
}

function deadwoodSide(): Tile {
  const w = blotches(73, 3);
  const line = (x: number, y: number): number => tri((x / SIZE) * 4 + (w(x, y) - 0.5) * 0.9);
  return new Tile(73)
    .tones(ramp('#6d6568', '#807879', '#928a88', '#a69e99'), (x, y) => line(x, y) * 0.65 + w(y, x) * 0.4)
    .blend(rgb('#4f474f'), (x, y) => (1 - smooth(0.05, 0.2, line(x, y))) * smooth(0.35, 0.6, w(x + 8, y)) * 0.9);
}

/** Presjek debla: jedna zavojnica umjesto godova, znak vjetra koji ga je uvio. */
function trunkTop(seed: number, tones: readonly Rgb[], line: Rgb, bark: Rgb): Tile {
  const w = wind(seed, 2, 5);
  const t = new Tile(seed).tones(tones, (x, y) => w(x, y) * 0.8 + 0.1);
  t.stroke(spiral(H, H, 0.5, 13.2, 3.4, seed), { width: 1.5, color: line, alpha: 0.75, wrap: false });
  return t.blend(bark, (x, y) => smooth(13.2, 14.4, Math.max(Math.abs(x - H), Math.abs(y - H)) * 0.55 + Math.hypot(x - H, y - H) * 0.42));
}

interface LeafStyle { dark: Rgb; mid: Rgb; light: Rgb; tip: Rgb; }

function leaves(seed: number, s: LeafStyle, kind: 'sickle' | 'flame' | 'needle'): Tile {
  const b = blotches(seed, 3);
  const t = new Tile(seed).tones([mix(s.dark, P.ink, 0.22), s.dark], (x, y) => b(x, y));
  t.setAlpha((x, y) => smooth(0.3, 0.36, blotches(seed + 40, 4)(x, y)));
  const r = t.rng;
  const count = kind === 'needle' ? 44 : 30;
  for (let i = 0; i < count; i++) {
    const layer = i / count;
    const col = layer < 0.35 ? s.dark : layer < 0.75 ? s.mid : s.light;
    const x = r() * SIZE, y = r() * SIZE;
    if (kind === 'needle') {
      const a = Math.PI * (0.25 + (r() - 0.5) * 0.9), l = 7 + r() * 3;
      t.stroke([x, y, x + Math.cos(a) * l, y + Math.sin(a) * l], { width: 1.9, color: i % 7 === 6 ? s.tip : col, taper: 1, cut: true });
      continue;
    }
    const l = kind === 'sickle' ? 7 + r() * 3 : 5.5 + r() * 2.5;
    const a = kind === 'sickle' ? 0.5 + r() * 0.7 : 1.2 + r() * 0.8;
    const c = Math.cos(a), n = Math.sin(a), k = kind === 'sickle' ? 2.2 : 0.4;
    const mx = x + c * l * 0.5 - n * k, my = y + n * l * 0.5 + c * k;
    t.stroke([x, y, mx, my, x + c * l, y + n * l], { width: kind === 'sickle' ? 3.6 : 4.4, color: col, taper: 1, cut: true });
    if (layer > 0.45) t.stroke([x + c, y + n, mx, my], { width: 0.9, color: s.tip, alpha: 0.6, taper: 1 });
  }
  return t;
}

// ---------------------------------------------------------------- Rude

/** Žarnik: jedna savijena žila koja izlazi na rubovima i nastavlja se u susjedni blok. */
function oreEmber(): Tile {
  const t = stormstone();
  const main = [-2, 9, 5, 7, 10, 12, 15, 19, 22, 20, 27, 14, 30, 9, 37, 7];
  const side = [15, 19, 13, 25, 16, 30, 15, 35];
  for (const v of [main, side]) {
    t.stroke(v, { width: 6, color: rgb('#5a2838'), alpha: 0.8 });
    t.stroke(v, { width: 3.4, color: rgb('#d2492f') });
    t.stroke(v, { width: 1.4, color: rgb('#ffb45a') });
  }
  return t.stroke([22, 20, 25, 25, 24, 28], { width: 2.2, color: rgb('#e8663a'), taper: 0.8 });
}

/** Tutnjit: metalne zavojnice, kao zvučni valovi u kamenu. */
function oreThunder(): Tile {
  const t = stormstone();
  const coils: [number, number, number, number, number][] = [[11, 11, 7.6, 2, 0.4], [24, 24, 5.8, 1.6, 3.4], [25, 6, 3.4, 1.1, 1.5]];
  for (const [x, y, r, turns, a] of coils) {
    t.stroke(spiral(x + 0.7, y + 0.9, 0.4, r, turns, a), { width: 3, color: rgb('#23304a'), alpha: 0.85 });
    t.stroke(spiral(x, y, 0.4, r, turns, a), { width: 2.2, color: rgb('#3f98a4') });
    t.stroke(spiral(x - 0.4, y - 0.5, 0.4, r, turns, a), { width: 0.9, color: rgb('#a9ecea'), alpha: 0.9 });
  }
  return t;
}

/** Munjevac: kosi kristalni prorezi složeni u lepezu. */
function oreSpark(): Tile {
  const t = stormstone();
  const slits: [number, number, number, number, number][] = [
    [6, 22, 15, 5, 4.6], [13, 25, 20, 11, 4], [19, 27, 26, 17, 3.4], [23, 11, 28, 2, 3], [3, 11, 7, 4, 2.6],
  ];
  for (const [x0, y0, x1, y1, w] of slits) {
    t.stroke([x0, y0, x1, y1], { width: w + 1.8, color: rgb('#2c2c4d'), taper: 0.9 });
    t.stroke([x0, y0, x1, y1], { width: w, color: rgb('#e3c33f'), taper: 1 });
    t.stroke([x0 + 0.6, y0 - 0.8, x1 - 0.2, y1 + 0.8], { width: w * 0.4, color: rgb('#fffbd0'), taper: 1 });
  }
  return t;
}

// ---------------------------------------------------------------- Građa

function water(): Tile {
  const b = blotches(83, 2);
  return new Tile(83)
    .tones(ramp('#2f7fb4', '#3a92c2', '#4aa6cf', '#7cc8de'), (x, y) =>
      (Math.sin(((x + y) / SIZE) * TAU * 2 + b(x, y) * 6) * 0.5 + 0.5) * 0.55 + b(y, x) * 0.4)
    .setAlpha(() => 0.78);
}

/** Daske u uzorku riblje kosti (8x16), tiho obojene da veliki zidovi ne titraju. */
function planks(): Tile {
  const g = blotches(89, 4);
  const board = (x: number, y: number): { id: number; along: number; across: number } => {
    const cx = Math.floor(x / 8), cy = Math.floor(y / 8);
    const k = (((cx - cy) % 4) + 4) % 4;
    if (k < 2) {
      const sx = cx - k;
      return { id: ((sx + 8) % 4) * 5 + (cy % 4), along: x - sx * 8, across: y - cy * 8 };
    }
    const sy = cy - (3 - k);
    return { id: 23 + ((sy + 8) % 4) * 5 + (cx % 4), along: y - sy * 8, across: x - cx * 8 };
  };
  const t = new Tile(89).tones(ramp('#a9784f', '#bd8c5e', '#cb9d6e', '#dcb487'), (x, y) => {
    const b = board(x, y);
    const tone = ((b.id * 37) % 11) / 11;
    return 0.18 + tone * 0.38 + g(b.along * 0.5, b.across * 2 + b.id * 3) * 0.42;
  });
  return t.blend(rgb('#7c5340'), (x, y) => {
    const b = board(x, y);
    const e = Math.min(b.across, 8 - b.across, b.along, 16 - b.along);
    return (1 - smooth(0.3, 1.1, e)) * 0.75;
  });
}

/** Pločnik: velike zaobljene ploče s umetnutim rombom na sjecištu. */
function stoneTiles(): Tile {
  const w = wind(97, 2, 6);
  const at = (x: number, y: number): { e: number; d: number; id: number } => {
    const lx = ((x % 16) + 16) % 16 - 8, ly = ((y % 16) + 16) % 16 - 8;
    return { e: 8 - Math.max(Math.abs(lx), Math.abs(ly)), d: 16 - (Math.abs(lx) + Math.abs(ly)), id: (Math.floor(x / 16) + Math.floor(y / 16) * 2) & 3 };
  };
  return new Tile(97)
    .tones(ramp('#565e84', '#666e93', '#767ea2', '#8d95b5'), (x, y) => w(x, y) * 0.55 + [0.15, 0.32, 0.38, 0.2][at(x, y).id]!)
    .blend(rgb('#3d4368'), (x, y) => (1 - smooth(0.4, 1.3, Math.min(at(x, y).e, Math.abs(at(x, y).d - 4.2)))) * 0.85)
    .blend(rgb('#4fa9a6'), (x, y) => (1 - smooth(2.6, 3.6, at(x, y).d)) * 0.8);
}

/** Opeka od gline: ljuskasti red, svaka opeka zaobljena odozdo. */
function clayBricks(): Tile {
  const g = blotches(101, 4);
  const scale = (x: number, y: number): { e: number; id: number; v: number } => {
    const row = Math.floor(y / 8);
    for (let k = 1; k >= 0; k--) {
      const r = row - k, off = (r & 1) * 8;
      const cx = Math.floor((x - off) / 16) * 16 + off + 8;
      const ly = y - r * 8, lx = (x - cx) / 8;
      const bottom = 8 + 3.4 * Math.sqrt(Math.max(0, 1 - lx * lx));
      if (ly < bottom) return { e: Math.min(bottom - ly, (8 - Math.abs(x - cx)) + Math.max(0, ly - 8)), id: ((r + 4) % 4) * 3 + ((Math.floor(cx / 16) + 2) % 2), v: ly / 11 };
    }
    return { e: 0, id: 0, v: 1 };
  };
  return new Tile(101)
    .tones(ramp('#8f69a0', '#a47bb2', '#b88fc3', '#cfabd4'), (x, y) => {
      const s = scale(x, y);
      return 0.12 + ((s.id * 29) % 7) / 16 + s.v * 0.3 + g(x, y) * 0.28;
    })
    .blend(rgb('#684a80'), (x, y) => (1 - smooth(0.3, 1.3, scale(x, y).e)) * 0.85);
}

function skyglass(): Tile {
  const t = new Tile(103).clear(rgb('#d5f1f4'));
  const edge = (x: number, y: number): number => Math.min(x, y, SIZE - x, SIZE - y);
  t.blend(rgb('#9ccfdb'), (x, y) => 1 - smooth(1.6, 2.4, edge(x, y)), true);
  t.blend(rgb('#e9fbfb'), (x, y) => (1 - smooth(0.4, 1.2, edge(x, y))) * 0.8);
  const corner = (cx: number, cy: number): void => {
    t.stroke(spiral(cx, cy, 6.5, 6.5, 1), { width: 1.5, color: rgb('#b4dfe6'), cut: true, wrap: false });
  };
  corner(0, 0); corner(SIZE, SIZE);
  t.stroke([8, 19, 19, 8], { width: 1.7, color: rgb('#f3fdfd'), taper: 0.7, cut: true, wrap: false });
  return t.stroke([15, 20, 21, 14], { width: 1.3, color: rgb('#f3fdfd'), taper: 0.7, cut: true, wrap: false });
}

function lantern(): Tile {
  const t = new Tile(107).each((x, y) => {
    const d = Math.hypot((x - H) / 1.05, (y - H) / 1.2);
    return mix(rgb('#fff3c4'), rgb('#f09a3a'), smooth(2, 15, d));
  });
  for (const k of [-1, 1])
    for (const b of [4, 10]) t.stroke([H + k * 3, 2, H + k * b, 11, H + k * b, 21, H + k * 3, 30], { width: 1.4, color: rgb('#a3522f'), alpha: 0.75, wrap: false });
  t.blend(rgb('#3a2c46'), (_x, y) => Math.max(1 - smooth(2.2, 3.2, y), smooth(28.8, 29.8, y)));
  t.blend(rgb('#574263'), (x) => 1 - smooth(1, 1.9, Math.min(x, SIZE - x)));
  return t.stroke([6, 1.5, 26, 1.5], { width: 1, color: rgb('#8d6f8f'), wrap: false });
}

function workstumpTop(): Tile {
  const t = trunkTop(113, ramp('#a9784f', '#bd8c5e', '#d0a377'), rgb('#8a5c44'), rgb('#6e5559'));
  // Urezani mjerni križ i tirkizni klinovi razlikuju panj od običnog debla.
  t.stroke([7, 7, 25, 25], { width: 1.5, color: rgb('#5f3f3f'), alpha: 0.8, wrap: false });
  t.stroke([25, 7, 7, 25], { width: 1.5, color: rgb('#5f3f3f'), alpha: 0.8, wrap: false });
  for (const [x, y] of [[7, 7], [25, 7], [7, 25], [25, 25]] as const) t.blob(x, y, 2.3, 2.3, P.teal);
  return t.blob(H, H, 3, 3, P.amber).blob(H, H, 1.4, 1.4, rgb('#7c4a34'));
}

function workstumpSide(): Tile {
  const t = deadwoodSide().blend(rgb('#b07f57'), () => 0.55);
  t.stroke([0, 9, 16, 9, 32, 9], { width: 5.4, color: rgb('#54404e'), wrap: false });
  t.stroke([0, 9, 16, 9, 32, 9], { width: 3.4, color: P.teal, wrap: false });
  for (let x = 4; x < SIZE; x += 8) t.stroke([x - 2, 10.4, x + 2, 7.6], { width: 1.4, color: rgb('#d6f0e2'), wrap: false });
  // Ovješena alatka: kratki kljun i drška.
  t.stroke([16, 15, 16, 27], { width: 2, color: rgb('#6b4438'), wrap: false });
  return t.stroke([10, 19, 16, 15.5, 22, 19], { width: 2.6, color: rgb('#5c6489'), taper: 0.7, wrap: false });
}

function hearthTop(): Tile {
  const t = stoneTiles();
  t.blob(H, H, 12, 12, rgb('#33283f')).blob(H, H, 9.6, 9.6, rgb('#8c2f33'));
  t.blend(rgb('#ff9a3d'), (x, y) => (1 - smooth(5, 9.5, Math.hypot(x - H, y - H))) * smooth(0.35, 0.6, blotches(119, 5)(x, y)));
  return t.blend(rgb('#ffe28a'), (x, y) => (1 - smooth(2, 7, Math.hypot(x - H, y - H))) * smooth(0.5, 0.7, blotches(119, 5)(x, y)));
}

function hearthSide(): Tile {
  const t = stoneTiles();
  const arch = (x: number, y: number, r: number): number => {
    const dx = Math.abs(x - H);
    return y > 15 ? r - dx : r - Math.hypot(dx, y - 15);
  };
  t.blend(rgb('#a5553f'), (x, y) => (y < 28 ? smooth(0, 1, arch(x, y, 12)) : 0));
  t.blend(rgb('#2a1f33'), (x, y) => (y < 28 ? smooth(0, 1, arch(x, y, 9.4)) : 0));
  const flame: [number, number, number, Rgb][] = [[16, 9, 9, rgb('#e2502e')], [12, 14, 6, rgb('#e2502e')], [20.5, 13, 6, rgb('#e2502e')], [16, 14, 5.6, rgb('#ff9d3c')], [16, 19, 3, rgb('#fff0a8')]];
  for (const [x, top, w, c] of flame) t.stroke([x, 28, x - 1, (28 + top) / 2 + 1, x + 1, top], { width: w, color: c, taper: 0.9, wrap: false });
  return t.blend(rgb('#4a4f74'), (_x, y) => smooth(26.6, 27.4, y));
}

/** Znak sidra: kuka u obliku mjeseca oko zvijezde doma. */
function anchorSign(t: Tile, ink: Rgb): Tile {
  t.stroke([16, 6, 16, 25], { width: 2.6, color: ink, wrap: false });
  t.stroke([6.5, 17, 9, 23, 16, 26, 23, 23, 25.5, 17], { width: 2.8, color: ink, taper: 0.4, wrap: false });
  t.stroke([11, 12, 21, 12], { width: 2.2, color: ink, wrap: false });
  return t.blob(H, 7, 3.4, 3.4, ink).blob(H, 7, 1.8, 1.8, rgb('#ffe3a0'));
}

function anchorSide(): Tile {
  const w = blotches(127, 3);
  const t = new Tile(127).tones(ramp('#a8604a', '#c17657', '#d68d67', '#e6a57c'), (x, y) => w(x * 0.5, y * 2) * 0.9 + 0.05);
  anchorSign(t, rgb('#4a2c40'));
  t.blend(P.ink, (_x, y) => Math.max(1 - smooth(1.6, 2.4, y), smooth(29.6, 30.4, y)) * 0.75);
  return t;
}

function anchorTop(): Tile {
  const w = blotches(131, 3);
  const t = new Tile(131).tones(ramp('#a8604a', '#c17657', '#d68d67', '#e6a57c'), (x, y) => w(x, y));
  t.ring(H, H, 12, 2.2, rgb('#4a2c40')).ring(H, H, 8.4, 1.3, P.amber);
  for (let k = 0; k < 4; k++) {
    const a = (k * TAU) / 4;
    t.stroke([H, H, H + Math.cos(a) * 11, H + Math.sin(a) * 11], { width: 3, color: rgb('#4a2c40'), taper: 0.8, wrap: false });
  }
  return t.blob(H, H, 3.2, 3.2, rgb('#ffe3a0'));
}

function curtain(): Tile {
  const fold = (x: number, y: number): number => tri((x / SIZE) * 4 + Math.sin((y / SIZE) * TAU) * 0.1);
  const t = new Tile(137).tones(ramp('#8e3546', '#b04a4e', '#c95f57', '#e07f69'), (x, y) => fold(x, y) * 0.95);
  const band = (y0: number, c: Rgb, w: number): void => {
    t.blend(c, (x, y) => 1 - smooth(w / 2 - 0.5, w / 2 + 0.5, Math.abs(y - y0 - tri((x / SIZE) * 4) * 2)));
  };
  band(6, P.amber, 2); band(24, P.amber, 2); band(20.5, rgb('#7a2c45'), 1.3);
  return t;
}

function thatch(): Tile {
  const g = blotches(139, 8);
  // Snopovi slame prepleteni ukoso: smjer se mijenja u svakom polju.
  const at = (x: number, y: number): { s: number; e: number } => {
    const u = (x + y) / 8, v = (x - y) / 8 + 8;
    const flip = (Math.floor(u) + Math.floor(v)) & 1;
    const a = flip ? u : v, b = flip ? v : u;
    return { s: tri(a * 2) * 0.55 + (0.5 - Math.abs((b % 1) - 0.5)) * 0.5, e: Math.min(a % 1, 1 - (a % 1)) };
  };
  return new Tile(139)
    .tones(ramp('#a07f3c', '#bd9a4c', '#d6b562', '#ecd28a'), (x, y) => at(x, y).s * 0.85 + g(x, y) * 0.25)
    .blend(rgb('#6f5430'), (x, y) => (1 - smooth(0.02, 0.16, at(x, y).e)) * 0.75);
}

function thunderPlate(): Tile {
  const w = wind(149, 1, 5, 0.4);
  const t = new Tile(149).tones(ramp('#3f8a96', '#4f9fa8', '#63b5bb', '#8ad2d2'), (x, y) => w(x, y) * 0.7 + 0.35 - (y / SIZE) * 0.25);
  const edge = (x: number, y: number): number => Math.min(x, y, SIZE - x, SIZE - y);
  t.blend(rgb('#28586b'), (x, y) => (1 - smooth(0.7, 1.7, edge(x, y))) * 0.9);
  const bolt = [21, 4, 12, 14, 19, 17, 10, 28];
  t.stroke(bolt.map((v, i) => v + (i % 2 ? 0.8 : 0.6)), { width: 2.6, color: rgb('#2c6172'), wrap: false });
  t.stroke(bolt, { width: 1.6, color: rgb('#c5f3ea'), wrap: false });
  for (const [x, y] of [[5, 5], [27, 27]] as const) t.blob(x, y, 1.9, 1.9, rgb('#b8ebe6')).blob(x + 0.5, y + 0.6, 1.2, 1.2, rgb('#3b7f8c'));
  return t;
}

function ancientBase(seed = 151): Tile {
  const w = wind(seed, 2, 5), b = blotches(seed + 1, 3);
  return new Tile(seed).tones(ramp('#8b8074', '#9c9183', '#aea393', '#c3b9a7'), (x, y) => w(x, y) * 0.55 + b(x, y) * 0.45);
}

function ancient(): Tile {
  const t = ancientBase();
  const carve = (pts: number[]): void => {
    t.stroke(pts.map((v) => v + 0.7), { width: 1.9, color: rgb('#ddd4c2'), alpha: 0.7 });
    t.stroke(pts, { width: 1.8, color: rgb('#6b6160') });
  };
  // Urezani val oluje teče preko spojeva blokova.
  const waveLine = (y0: number): number[] => {
    const p: number[] = [];
    for (let i = 0; i <= 16; i++) p.push(i * 2, y0 + Math.sin((i / 16) * TAU) * 2.6);
    return p;
  };
  carve(waveLine(5)); carve(waveLine(27));
  carve(spiral(H, H, 0.6, 6, 1.6, 0.5));
  return t;
}

function beaconSide(on: boolean): Tile {
  const t = ancientBase(157);
  t.stroke([16, 3, 27, 16, 16, 29, 5, 16, 16, 3], { width: 3, color: rgb('#5d5460'), wrap: false });
  const inner = (x: number, y: number): number => 11.4 - (Math.abs(x - H) + Math.abs(y - H) * 0.86);
  t.blend(on ? rgb('#ffcf6a') : rgb('#4a4858'), (x, y) => smooth(0, 1, inner(x, y)));
  t.blend(on ? rgb('#fff6d2') : rgb('#62617a'), (x, y) => smooth(3, 6.5, inner(x, y)) * (x < H ? 1 : 0.65));
  t.stroke([16, 5, 16, 27], { width: 1, color: on ? rgb('#f0a63a') : rgb('#373648'), wrap: false });
  t.stroke([6, 16, 26, 16], { width: 1, color: on ? rgb('#f0a63a') : rgb('#373648'), wrap: false });
  const mark = on ? rgb('#5ff0d2') : rgb('#77706e');
  for (const [x, y] of [[4.5, 4.5], [27.5, 4.5], [4.5, 27.5], [27.5, 27.5]] as const) t.blob(x, y, 1.9, 1.9, mark);
  return t;
}

function beaconTop(on: boolean): Tile {
  const t = ancientBase(163);
  const rings: [number, string, string][] = [[12.5, '#5d5460', '#5d5460'], [10.8, '#4a4858', '#f0a63a'], [8, '#5a5970', '#ffd98a'], [5, '#4a4858', '#ffeeb8'], [2.6, '#6d6c86', '#fffdf0']];
  for (const [r, off, lit] of rings) t.blob(H, H, r, r, rgb(on ? lit : off));
  for (let k = 0; k < 8; k++) {
    const a = (k * TAU) / 8 + 0.2;
    t.stroke([H + Math.cos(a) * 5.5, H + Math.sin(a) * 5.5, H + Math.cos(a + 0.4) * 10.5, H + Math.sin(a + 0.4) * 10.5], { width: 1, color: rgb(on ? '#e0882e' : '#373648'), wrap: false });
  }
  return t;
}

function woven(seed: number, tones: readonly Rgb[], accent: Rgb): Tile {
  const weave = (x: number, y: number): number => {
    const u = Math.floor(x / 4), v = Math.floor(y / 4);
    const over = (u + v) & 1;
    const a = over ? (x % 4) / 4 : (y % 4) / 4, b = over ? (y % 4) / 4 : (x % 4) / 4;
    return Math.sin(a * Math.PI) * 0.6 + Math.sin(b * Math.PI) * 0.3;
  };
  const t = new Tile(seed).tones(tones, (x, y) => weave(x, y) + (blotches(seed, 3)(x, y) - 0.5) * 0.3);
  return t.blend(accent, (x, y) => {
    const d = Math.abs(tri(x / SIZE + 0.5) * 16 - (16 - tri(y / 16) * 8 - 4));
    return (1 - smooth(1, 2, d)) * 0.7 * (0.45 + weave(x, y) * 0.6);
  });
}

// ---------------------------------------------------------------- Biljke

function blade(t: Tile, x: number, h: number, lean: number, w: number, c: Rgb, light: Rgb): void {
  const top = SIZE - h;
  const p = [x, SIZE + 1, x + lean * 0.15, SIZE - h * 0.45, x + lean * 0.55, SIZE - h * 0.8, x + lean, top];
  t.stroke(p, { width: w, color: c, cut: true, wrap: false, taper: 0.55 });
  t.stroke([x + lean * 0.15, SIZE - h * 0.45, x + lean * 0.55, SIZE - h * 0.8, x + lean, top], { width: w * 0.4, color: light, alpha: 0.8, wrap: false, taper: 1 });
}

function windgrass(): Tile {
  const t = new Tile(167).clear(rgb('#3fb79d'));
  const d = rgb('#1f8a80'), m = rgb('#39b89c'), l = rgb('#a6ecc9');
  blade(t, 9, 17, 9, 3, d, m); blade(t, 21, 19, 8, 3, d, m); blade(t, 14, 26, 11, 3.2, m, l);
  blade(t, 6, 22, 9, 2.8, m, l); blade(t, 19, 14, 10, 2.8, m, l); blade(t, 24, 12, 5, 2.4, d, l);
  // Klasovi povijeni niz vjetar.
  t.stroke([23, 7.5, 26, 5, 29, 5.5], { width: 3, color: rgb('#f0dfa0'), taper: 0.8, cut: true, wrap: false });
  return t.stroke([13.5, 11, 17, 9, 19.5, 10], { width: 2.7, color: rgb('#f0dfa0'), taper: 0.8, cut: true, wrap: false });
}

function cloudberry(): Tile {
  const t = new Tile(173).clear(rgb('#3d8f86'));
  t.stroke([16, 33, 15, 22, 11, 14], { width: 2, color: rgb('#6b4a5c'), cut: true, wrap: false });
  t.stroke([16, 28, 21, 19, 22, 13], { width: 1.8, color: rgb('#6b4a5c'), cut: true, wrap: false });
  const puffs: [number, number, number][] = [[9, 22, 6.4], [23, 22, 6.4], [16, 24, 7], [11, 14, 5.8], [21, 13, 5.6]];
  for (const [x, y, r] of puffs) t.blob(x, y + 1, r, r * 0.86, rgb('#2c7f7b'), 1, true);
  for (const [x, y, r] of puffs) t.blob(x - 0.7, y - 0.4, r * 0.8, r * 0.66, rgb('#379a8b'));
  for (const [x, y, r] of puffs) t.blob(x - 1.5, y - 1.8, r * 0.42, r * 0.3, rgb('#74cfae'));
  for (const [x, y] of [[8, 19], [14, 26], [20, 20], [25, 25], [13, 12], [22, 10]] as const)
    t.blob(x, y, 2.4, 2.4, rgb('#c2486f'), 1, true).blob(x - 0.4, y - 0.5, 1.7, 1.6, rgb('#f08fae')).blob(x - 0.8, y - 0.9, 0.7, 0.7, rgb('#fff0f2'));
  return t;
}

function emberbloom(): Tile {
  const t = new Tile(179).clear(rgb('#e8703c'));
  t.stroke([16, 33, 15, 24, 17, 15], { width: 1.9, color: rgb('#5b6a3e'), cut: true, wrap: false });
  t.stroke([16, 29, 10, 25, 7, 20], { width: 2.8, color: rgb('#7d8a45'), taper: 0.8, cut: true, wrap: false });
  t.stroke([16, 27, 22, 24, 25, 19], { width: 2.8, color: rgb('#7d8a45'), taper: 0.8, cut: true, wrap: false });
  const petal = (a: number, l: number, w: number, c: Rgb): void => {
    const x = Math.cos(a), y = Math.sin(a);
    t.stroke([17, 15, 17 + x * l * 0.6 - y * 1.4, 15 + y * l * 0.6 + x * 1.4, 17 + x * l, 15 + y * l], { width: w, color: c, taper: 0.8, cut: true, wrap: false });
  };
  for (let k = 0; k < 5; k++) petal(-Math.PI + 0.1 + k * 0.72, 11, 4.6, rgb('#d2452f'));
  for (let k = 0; k < 4; k++) petal(-Math.PI + 0.46 + k * 0.72, 8.5, 3.6, rgb('#ff8a3f'));
  return t.blob(17, 14.5, 3, 2.6, rgb('#ffd873'), 1, true).blob(17, 14, 1.5, 1.3, rgb('#fffbe0'));
}

function frostbell(): Tile {
  const t = new Tile(181).clear(rgb('#8fc0ea'));
  const stem = rgb('#5b86a8');
  t.stroke([15, 33, 14, 20, 17, 9, 23, 7], { width: 1.7, color: stem, cut: true, wrap: false });
  t.stroke([14.5, 22, 10, 14, 7, 13], { width: 1.5, color: stem, cut: true, wrap: false });
  t.stroke([15, 31, 21, 27, 24, 23], { width: 2.4, color: rgb('#7fb3bd'), taper: 0.8, cut: true, wrap: false });
  t.stroke([15, 32, 9, 29, 6, 26], { width: 2.4, color: rgb('#7fb3bd'), taper: 0.8, cut: true, wrap: false });
  const bell = (x: number, y: number, s: number): void => {
    t.stroke([x, y, x, y + 6 * s], { width: 5 * s, color: rgb('#6fa3df'), cut: true, wrap: false });
    t.stroke([x - 3.4 * s, y + 8 * s, x, y + 6.4 * s, x + 3.4 * s, y + 8 * s], { width: 2.4 * s, color: rgb('#a9d8ff'), cut: true, wrap: false });
    t.stroke([x - 1 * s, y + 0.5, x - 1.2 * s, y + 5 * s], { width: 1.3 * s, color: rgb('#e4f5ff'), wrap: false });
    t.blob(x, y + 9.4 * s, 1.2 * s, 1.2 * s, rgb('#ffe9a8'), 1, true);
  };
  bell(23, 8, 1.1); bell(7, 14, 0.95); bell(15, 12, 0.8);
  return t;
}

/** Svjetlica: staklasti mjehurići na tankim stapkama. */
function glowcap(): Tile {
  const t = new Tile(191).clear(rgb('#58c9ae'));
  const bulb = (x: number, y: number, r: number, bx: number): void => {
    t.stroke([bx, 33, (bx + x) / 2 + 1, (y + 32) / 2, x, y], { width: 1.5, color: rgb('#3b7f86'), cut: true, wrap: false });
    t.blob(x, y, r, r * 1.18, rgb('#3fb39b'), 1, true).blob(x, y + 0.2, r * 0.76, r * 0.9, rgb('#8ff0d0')).blob(x - r * 0.2, y + r * 0.1, r * 0.4, r * 0.5, rgb('#f3fff2'));
    t.stroke([x - r * 0.7, y - r * 0.9, x, y - r * 1.5, x + r * 0.7, y - r * 0.9], { width: 1.5, color: rgb('#2f6f7d'), cut: true, wrap: false });
  };
  bulb(10, 16, 4.8, 14); bulb(22, 21, 4, 18); bulb(17, 27, 2.8, 16); bulb(6, 26, 2.4, 11);
  return t;
}

/** Slikar svake pločice. Zapis po ključu jamči da nijedna tekstura ne nedostaje. */
export const PAINTERS: Readonly<Record<TextureKey, () => Tile>> = {
  stormstone,
  deepstone,
  loam: () => loam(),
  moss_teal_top: () => mossTop(3, TEAL, rgb('#8fe3c2')),
  moss_teal_side: () => mossSide(3, TEAL, rgb('#8fe3c2')),
  moss_amber_top: () => mossTop(5, AMBER, rgb('#fbd98c')),
  moss_amber_side: () => mossSide(5, AMBER, rgb('#fbd98c')),
  moss_frost_top: () => mossTop(7, FROST, rgb('#f6fdfb')),
  moss_frost_side: () => mossSide(7, FROST, rgb('#f6fdfb')),
  withered_top: () => withered(37),
  withered_side: () => {
    const t = loam();
    const px = withered(37).toPixels();
    return t.each((x, y, i) => {
      const p = (i / 3) * 4;
      const m = 1 - smooth(6, 13, y + Math.sin((x / SIZE) * TAU * 3) * 2);
      return mix(mix(t.at(i), rgb('#5e5560'), 0.35), [px[p]!, px[p + 1]!, px[p + 2]!], m);
    });
  },
  glass_sand: glassSand,
  cloud_clay: cloudClay,
  trunk_wind_side: trunkWind,
  trunk_wind_top: () => trunkTop(63, ramp('#c9a9a0', '#d8bcae', '#e6d0be'), rgb('#96707f'), rgb('#6a5069')),
  leaf_wind: () => leaves(65, { dark: rgb('#2a9a8b'), mid: rgb('#3fc0a2'), light: rgb('#6bdcb4'), tip: rgb('#c4f7d8') }, 'sickle'),
  trunk_ember_side: trunkEmber,
  trunk_ember_top: () => trunkTop(68, ramp('#8a4a44', '#a05a4b', '#b76e57'), rgb('#5a2c38'), rgb('#3b2230')),
  leaf_ember: () => leaves(70, { dark: rgb('#cb4f3b'), mid: rgb('#ec7643'), light: rgb('#fba25a'), tip: rgb('#ffdd94') }, 'flame'),
  trunk_frost_side: trunkFrost,
  trunk_frost_top: () => trunkTop(72, ramp('#b3c4d8', '#c5d4e3', '#d8e4ec'), rgb('#7d93b5'), rgb('#748bb0')),
  leaf_frost: () => leaves(74, { dark: rgb('#5aa6c6'), mid: rgb('#84cae0'), light: rgb('#b2e3ee'), tip: rgb('#f3fdfd') }, 'needle'),
  deadwood_side: deadwoodSide,
  deadwood_top: () => trunkTop(75, ramp('#8d8583', '#9e9693', '#b0a8a3'), rgb('#6a6266'), rgb('#5f575d')),
  ore_ember: oreEmber,
  ore_thunder: oreThunder,
  ore_spark: oreSpark,
  water,
  planks,
  stone_tiles: stoneTiles,
  clay_bricks: clayBricks,
  skyglass,
  lantern,
  workstump_top: workstumpTop,
  workstump_side: workstumpSide,
  hearth_top: hearthTop,
  hearth_side: hearthSide,
  anchor_top: anchorTop,
  anchor_side: anchorSide,
  curtain,
  thatch,
  thunder_plate: thunderPlate,
  ancient,
  beacon_off_side: () => beaconSide(false),
  beacon_on_side: () => beaconSide(true),
  beacon_off_top: () => beaconTop(false),
  beacon_on_top: () => beaconTop(true),
  cloudberry,
  windgrass,
  emberbloom,
  frostbell,
  glowcap,
  ice,
  woven_teal: () => woven(193, ramp('#1f6f6f', '#2c8f86', '#3dac9b', '#6cc9b2'), rgb('#f2e2b4')),
  woven_coral: () => woven(197, ramp('#a5413f', '#c9574f', '#e2705f', '#f3967e'), rgb('#fbe0b0')),
};

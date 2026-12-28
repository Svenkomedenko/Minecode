type P = readonly [number, number];

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lomljena crta između dviju točaka: `rough` je najveći otklon kao udio duljine. */
function crag(r: () => number, a: P, b: P, depth: number, rough: number): P[] {
  if (depth === 0) return [a];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t = 0.38 + r() * 0.24;
  const off = (r() - 0.5) * 2 * rough * len;
  const m: P = [a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / len) * off, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / len) * off];
  return [...crag(r, a, m, depth - 1, rough), ...crag(r, m, b, depth - 1, rough)];
}

const d = (points: readonly P[]): string => `M${points.map((p) => `${p[0].toFixed(0)} ${p[1].toFixed(0)}`).join('L')}Z`;

interface Peak { top: P; left: P; right: P; seed: number; ribs: number }

function peak({ top, left, right, seed, ribs }: Peak, lit: string, shade: string, deep: string): string {
  const r = random(seed);
  const lr = [...crag(r, left, top, 5, 0.09), top];
  const rr = [...crag(r, top, right, 5, 0.09), right];
  const base: P = [top[0] + (right[0] - top[0]) * 0.12, Math.max(left[1], right[1])];
  const spine = [...crag(r, base, top, 5, 0.13)];
  let out = `<path fill="${lit}" d="${d([...lr, ...rr])}"/><path fill="${shade}" d="${d([...rr, base, ...spine])}"/>`;
  // Kuloari: tamniji klinovi koji od grebena padaju niz obje strane.
  for (let i = 0; i < ribs; i++) {
    const onRight = i % 2 === 0;
    const line = onRight ? rr : lr;
    const from = line[Math.floor((onRight ? 0.08 + r() * 0.6 : 0.35 + r() * 0.55) * line.length)];
    if (!from) continue;
    const h = Math.min(120 + r() * 230, base[1] - 60 - from[1]);
    if (h < 60) continue;
    const lean = onRight ? 0.25 + r() * 0.3 : -0.05 - r() * 0.25;
    const to: P = [from[0] + h * lean, from[1] + h];
    const w = 16 + r() * 34;
    out += `<path fill="${onRight ? deep : shade}" d="${d([...crag(r, from, to, 3, 0.1), to, ...crag(r, to, [from[0] + w, from[1] + 14 + r() * 20], 3, 0.12)])}"/>`;
  }
  return out;
}

function trees(r: () => number, count: number, x0: number, x1: number, slope: (x: number) => number, size: number, fill: string): string {
  let path = '';
  for (let i = 0; i < count; i++) {
    const x = x0 + (x1 - x0) * ((i + r() * 0.9) / count);
    const h = size * (0.6 + r() * 0.8);
    const y = slope(x) + r() * size * 0.5;
    path += `M${x.toFixed(0)} ${(y - h).toFixed(0)}l${(h * 0.2).toFixed(1)} ${h.toFixed(0)}h${(-h * 0.4).toFixed(1)}z`;
  }
  return `<path fill="${fill}" d="${path}"/>`;
}

/** Plakatna planina u četiri boje; vidi se dok 3D prikaz nije spreman i ostaje kao rezerva. */
export function backdrop(): string {
  const r = random(41);
  const near = (x: number): number => 800 - (x - 500) * 0.17 + Math.sin(x / 170) * 9;
  return '<svg viewBox="0 0 1600 900" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">'
    + '<defs><linearGradient id="nebo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9d3e6"/><stop offset=".7" stop-color="#eef4f8"/></linearGradient></defs>'
    + '<rect width="1600" height="900" fill="url(#nebo)"/>'
    + '<circle cx="1392" cy="216" r="88" fill="#ff5a1f"/>'
    + peak({ top: [760, 330], left: [380, 720], right: [1090, 700], seed: 7, ribs: 5 }, '#dfeaf2', '#a9c4d9', '#94b4cd')
    + peak({ top: [1500, 300], left: [1180, 720], right: [1840, 720], seed: 19, ribs: 5 }, '#dfeaf2', '#a9c4d9', '#94b4cd')
    + peak({ top: [1120, 96], left: [560, 790], right: [1640, 780], seed: 23, ribs: 15 }, '#fbfdfe', '#5f8bb0', '#33608a')
    + trees(r, 74, 420, 1600, (x) => 722 - (x - 400) * 0.055 + Math.sin(x / 120) * 14, 34, '#1d4166')
    + '<path fill="#fff" d="M0 900V850L420 800Q900 740 1600 612V900z"/>'
    + '<path fill="#dce8f1" d="M0 900V872L640 842Q1140 800 1600 716V900z"/>'
    // Trag jednog skijaša: dva usporedna reza od šume do donjeg ruba.
    + '<g fill="none" stroke="#7fa3c0" stroke-width="2.2"><path d="M1452 645c-60 14-128 22-120 44s128 14 116 44-190 24-184 56 190 20 170 60-210 30-250 60"/><path d="M1458 648c-60 14-128 22-120 43s128 14 116 45-190 24-184 55 190 20 170 61-210 30-250 60"/></g>'
    + trees(random(5), 13, 1010, 1240, (x) => near(x) + 12, 84, '#0e1f3d')
    + trees(random(9), 9, 1486, 1610, (x) => near(x) + 60, 120, '#0e1f3d')
    + '</svg>';
}

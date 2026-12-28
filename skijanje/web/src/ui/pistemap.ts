import type { LiftData, MountainData, PisteColor, PropKind } from '../shared/mountain-types';
import { escapeHtml, h } from './dom';
import type { Translate } from './i18n';

export const PISTE_FILL: Record<PisteColor, string> = { green: '#148a4a', blue: '#1763c6', red: '#cf1f2e', black: '#14181f' };

type Pt = [number, number];

export interface PisteMap {
  readonly el: HTMLElement;
  select(spawnId: string | null): void;
  /** Ističe stazu ili lift po oznaci; null uklanja isticanje. */
  focus(id: string | null): void;
  setPlayer(x: number, z: number, heading: number): void;
}

interface MapOptions {
  onSpawn?: (id: string) => void;
  onHover?: (id: string | null) => void;
}

const f = (v: number): string => v.toFixed(0);

/** Visine poznate iz podataka (užad, vrata, objekti): dovoljno za mekane izohipse bez preuzimanja mreže terena. */
function heightSamples(m: MountainData): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const l of m.lifts) for (const t of l.towers) out.push([t.x, t.z, t.y]);
  for (const l of m.lifts) for (const p of [l.bottomStation, l.topStation, l.queue, l.exit]) out.push([p.x, p.z, p.y]);
  for (const s of m.spawns) out.push([s.x, s.z, s.y]);
  for (const r of m.races) for (const g of r.gates) out.push([g.x, g.z, g.y]);
  const step = Math.max(1, Math.floor(m.props.length / 260));
  for (let i = 0; i < m.props.length; i += step) { const p = m.props[i]; if (p) out.push([p.x, p.z, p.y]); }
  return out;
}

const contourCache = new WeakMap<MountainData, string>();

function contours(m: MountainData, x0: number, z0: number, x1: number, z1: number): string {
  const cached = contourCache.get(m);
  if (cached !== undefined) return cached;
  const samples = heightSamples(m);
  if (samples.length < 6) return '';
  const N = 44;
  const dx = (x1 - x0) / N; const dz = (z1 - z0) / N;
  const grid = new Float32Array((N + 1) * (N + 1));
  let lo = Infinity; let hi = -Infinity;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = x0 + i * dx; const z = z0 + j * dz;
    let w = 0; let v = 0;
    for (const s of samples) {
      const q = 1 / ((s[0] - x) ** 2 + (s[1] - z) ** 2 + 9000) ** 1.6;
      w += q; v += q * s[2];
    }
    const y = v / w;
    grid[j * (N + 1) + i] = y;
    lo = Math.min(lo, y); hi = Math.max(hi, y);
  }
  let minor = ''; let major = '';
  const spacing = 25;
  for (let level = Math.ceil(lo / spacing) * spacing; level < hi; level += spacing) {
    let path = '';
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = grid[j * (N + 1) + i] ?? 0; const b = grid[j * (N + 1) + i + 1] ?? 0;
      const c = grid[(j + 1) * (N + 1) + i + 1] ?? 0; const e = grid[(j + 1) * (N + 1) + i] ?? 0;
      const hits: string[] = [];
      const cut = (p: number, q: number, px: number, pz: number, qx: number, qz: number): void => {
        if ((p < level) === (q < level)) return;
        const t = (level - p) / (q - p);
        hits.push(`${f(x0 + (i + px + (qx - px) * t) * dx)} ${f(z0 + (j + pz + (qz - pz) * t) * dz)}`);
      };
      cut(a, b, 0, 0, 1, 0); cut(b, c, 1, 0, 1, 1); cut(c, e, 1, 1, 0, 1); cut(e, a, 0, 1, 0, 0);
      if (hits.length >= 2) path += `M${hits[0]}L${hits[1]}`;
      if (hits.length === 4) path += `M${hits[2]}L${hits[3]}`;
    }
    if (level % 100 === 0) major += path; else minor += path;
  }
  const svg = `<path class="iso" d="${minor}"/><path class="iso iso-major" d="${major}"/>`;
  contourCache.set(m, svg);
  return svg;
}

/** Zaobljena crta kroz točke (Catmull-Rom kao Bézier), da staza na karti izgleda nacrtano, a ne izlomljeno. */
function smoothPath(pts: readonly Pt[]): string {
  const first = pts[0];
  if (!first) return '';
  let out = `M${f(first[0])} ${f(first[1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] ?? pts[i + 1];
    if (!p0 || !p1 || !p2 || !p3) continue;
    out += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return out;
}

const LANDMARKS: Partial<Record<PropKind, string>> = {
  hut: 'M-26 6V-10L0-30L26-10V6z', restaurant: 'M-34 8V-10L-12-28L12-28L34-10V8z', patrolHut: 'M-22 6V-8L0-24L22-8V6z', summitCross: 'M-5 10V-26H-18V-36H-5V-52H5V-36H18V-26H5V10z',
};

function liftLine(l: LiftData): string {
  const a = l.bottomStation; const b = l.topStation;
  const n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 150));
  let marks = '';
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const nx = -(b.z - a.z) / len; const nz = (b.x - a.x) / len;
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n; const z = a.z + ((b.z - a.z) * i) / n;
    marks += `M${f(x - nx * 15)} ${f(z - nz * 15)}L${f(x + nx * 15)} ${f(z + nz * 15)}`;
  }
  const station = (x: number, z: number): string => `<rect x="${f(x - 17)}" y="${f(z - 17)}" width="34" height="34" rx="4"/>`;
  return `<g class="map-lift" data-id="${escapeHtml(l.id)}"><path class="map-hit" d="M${f(a.x)} ${f(a.z)}L${f(b.x)} ${f(b.z)}"/>`
    + `<path class="map-rope" d="M${f(a.x)} ${f(a.z)}L${f(b.x)} ${f(b.z)}"/><path class="map-ticks" d="${marks}"/>${station(a.x, a.z)}${station(b.x, b.z)}</g>`;
}

export function createPisteMap(m: MountainData, t: Translate, opts: MapOptions = {}): PisteMap {
  let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
  const grow = (x: number, z: number): void => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  for (const p of m.pistes) for (const [x, z] of p.line) grow(x, z);
  for (const l of m.lifts) { grow(l.bottomStation.x, l.bottomStation.z); grow(l.topStation.x, l.topStation.z); }
  const pad = 130;
  x0 -= pad; x1 += pad; z0 -= pad + 90; z1 += pad - 30;
  // Izohipse se crtaju šire od okvira jer karta u širokom prostoru pokazuje i okolni teren.
  const wide = Math.max(0, (z1 - z0) * 0.55);

  let pistes = ''; let numbers = '';
  for (const p of m.pistes) {
    const step = Math.max(1, Math.round(p.line.length / 48));
    const pts: Pt[] = [];
    p.line.forEach(([x, z], i) => { if (i % step === 0 || i === p.line.length - 1) pts.push([x, z]); });
    const path = smoothPath(pts);
    const mid = pts[Math.floor(pts.length * (0.42 + (p.number % 3) * 0.09))] ?? pts[0];
    pistes += `<g class="map-piste" data-id="${escapeHtml(p.id)}" style="--c:${PISTE_FILL[p.color]}"><path class="map-hit" d="${path}"/><path class="map-case" d="${path}"/><path class="map-run" d="${path}"/></g>`;
    if (mid) numbers += `<g class="map-num" transform="translate(${f(mid[0])} ${f(mid[1])})" style="--c:${PISTE_FILL[p.color]}"><circle r="44"/><text dy="21">${p.number}</text></g>`;
  }
  const lifts = m.lifts.map(liftLine).join('');
  let marks = '';
  for (const p of m.props) {
    const shape = LANDMARKS[p.kind];
    if (shape) marks += `<path class="map-mark" transform="translate(${f(p.x)} ${f(p.z)})" d="${shape}"/>`;
  }
  const spawns = m.spawns.map((s) => `<g class="map-spawn" data-spawn="${escapeHtml(s.id)}" transform="translate(${f(s.x)} ${f(s.z)})"><title>${escapeHtml(t.name(s.name))}</title><circle class="map-hit-dot" r="80"/><g class="map-pin"><path d="M0 0L-32-50A42 42 0 1 1 32-50z"/><circle cy="-74" r="15"/></g></g>`).join('');

  const el = h('div', { class: 'map', role: 'img', 'aria-label': t('free.map') });
  el.innerHTML = `<svg viewBox="${f(x0)} ${f(z0)} ${f(x1 - x0)} ${f(z1 - z0)}" preserveAspectRatio="xMidYMid meet">`
    + `${contours(m, x0 - wide, z0 - 60, x1 + wide, z1 + 60)}${lifts}${pistes}${marks}${numbers}${spawns}`
    + '<g class="map-you" visibility="hidden"><circle r="62"/><path d="M0-40L27 32L0 16L-27 32z"/></g></svg>';
  const you = el.querySelector<SVGGElement>('.map-you');

  el.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<SVGElement>('[data-spawn]')?.dataset['spawn'];
    if (id) opts.onSpawn?.(id);
  });
  if (opts.onHover) {
    const hover = opts.onHover;
    el.addEventListener('pointerover', (e) => hover((e.target as Element).closest<SVGElement>('[data-id]')?.dataset['id'] ?? null));
    el.addEventListener('pointerleave', () => hover(null));
  }

  return {
    el,
    select(id) {
      for (const s of el.querySelectorAll<SVGElement>('.map-spawn')) {
        const on = s.dataset['spawn'] === id;
        s.classList.toggle('on', on);
        // SVG nema z-index: odabrana oznaka mora biti zadnja da je susjedne ne prekriju.
        if (on) s.parentNode?.insertBefore(s, you);
      }
    },
    focus(id) {
      el.classList.toggle('dim', id !== null);
      for (const g of el.querySelectorAll<SVGElement>('[data-id]')) g.classList.toggle('on', g.dataset['id'] === id);
    },
    setPlayer(x, z, heading) {
      if (!you) return;
      you.setAttribute('visibility', 'visible');
      you.setAttribute('transform', `translate(${f(x)} ${f(z)}) rotate(${f((-heading * 180) / Math.PI)})`);
    },
  };
}

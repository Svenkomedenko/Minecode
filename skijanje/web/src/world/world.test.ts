import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Obstacle, PisteHit, SurfaceSample, Vec3 } from '../shared/contracts';
import { mulberry32 } from './random';
import { loadMountainNode, PLANINA_DIR } from './node';
import { kickerHeight } from './shapes';

const m = loadMountainNode();
const n: Vec3 = { x: 0, y: 0, z: 0 };
const s: SurfaceSample = { groomed: 0, powder: 0, ice: 0, rock: 0, sdf: 0, lateral: 0 };
const hit: PisteHit = { piste: null, t: 0, lateral: 0, distance: 0 };
const GOLDEN = `${PLANINA_DIR}provjera.json`;

interface Golden { x: number; z: number; h: number; nx: number; ny: number; nz: number; sdf: number; ice: number }

/** Točke za usporedbu s GDScriptom: nasumične, uz staze, u grbama i na skakaonicama. */
function goldenPoints(): Golden[] {
  const rnd = mulberry32(77);
  const pts: [number, number][] = [];
  for (let i = 0; i < 90; i++) pts.push([rnd() * 3060 - 1530, rnd() * 3060 - 1530]);
  for (let i = 0; i < 70; i++) {
    const line = m.data.pistes[i % m.data.pistes.length]!.line;
    const p = line[Math.floor(rnd() * line.length)]!;
    pts.push([p[0] + (rnd() - 0.5) * p[2], p[1] + (rnd() - 0.5) * p[2]]);
  }
  for (let i = 0; i < 25; i++) {
    const g = m.data.moguls[i % m.data.moguls.length]!;
    pts.push([g.x + (rnd() - 0.5) * 12, g.z + (rnd() - 0.5) * 30]);
  }
  for (let i = 0; i < 15; i++) {
    const k = m.data.kickers[i % m.data.kickers.length]!;
    const a = rnd() * k.length, b = (rnd() - 0.5) * k.width;
    pts.push([k.x + Math.sin(k.heading) * a + Math.cos(k.heading) * b, k.z + Math.cos(k.heading) * a - Math.sin(k.heading) * b]);
  }
  const r = (v: number): number => Math.round(v * 1e5) / 1e5;
  return pts.map(([px, pz]) => {
    const x = Math.round(px * 100) / 100, z = Math.round(pz * 100) / 100;
    m.normal(x, z, n);
    m.surface(x, z, s);
    return { x, z, h: r(m.height(x, z)), nx: r(n.x), ny: r(n.y), nz: r(n.z), sdf: r(s.sdf), ice: r(s.ice) };
  });
}

describe('planina', () => {
  it('dekodira visine u očekivanom rasponu', () => {
    let lo = Infinity, hi = -Infinity;
    for (const v of m.raw.heights) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    expect(lo).toBeGreaterThan(1100);
    expect(hi).toBeGreaterThan(1700);
    expect(hi).toBeLessThan(1950);
    expect(m.raw.trees.length / 6).toBeGreaterThan(18000);
  });

  it('visine u JSON-u odgovaraju mreži', () => {
    const poses = [...m.data.spawns, ...m.data.lifts.flatMap((l) => [l.queue, l.board, l.exit]),
      ...m.data.races.flatMap((r) => [r.start, r.finish, ...r.gates]), ...m.data.kickers];
    for (const p of poses) {
      // Rub skakaonice i grbe nisu dio mreže; zapisana je visina snijega bez njih.
      if (m.data.moguls.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < 100)) continue;
      expect(Math.abs(m.terrainHeight(p.x, p.z) - p.y)).toBeLessThan(0.03);
    }
  });

  it('visina je neprekidna preko granica ćelija', () => {
    const rnd = mulberry32(5);
    for (let i = 0; i < 3000; i++) {
      const x = -1536 + 3 * Math.floor(rnd() * 1022 + 1), z = rnd() * 3000 - 1500;
      expect(Math.abs(m.terrainHeight(x - 1e-5, z) - m.terrainHeight(x + 1e-5, z))).toBeLessThan(1e-3);
      expect(Math.abs(m.terrainHeight(z, x - 1e-5) - m.terrainHeight(z, x + 1e-5))).toBeLessThan(1e-3);
    }
  });

  it('normala se slaže s konačnim razlikama', () => {
    const rnd = mulberry32(6), e = 0.02;
    for (let i = 0; i < 2000; i++) {
      const g = m.data.moguls[0]!;
      const moguls = i % 4 === 0;
      const x = moguls ? g.x + rnd() * 16 - 8 : rnd() * 2900 - 1450, z = moguls ? g.z + rnd() * 60 - 30 : rnd() * 2900 - 1450;
      if (m.data.kickers.some((k) => Math.hypot(k.x - x, k.z - z) < 20)) continue;
      const gx = (m.height(x + e, z) - m.height(x - e, z)) / (2 * e), gz = (m.height(x, z + e) - m.height(x, z - e)) / (2 * e);
      const l = 1 / Math.hypot(gx, 1, gz);
      m.normal(x, z, n);
      expect(Math.abs(n.x + gx * l) + Math.abs(n.y - l) + Math.abs(n.z + gz * l)).toBeLessThan(0.02);
    }
  });

  it('os svake staze je uređena, a najbliža staza točna', () => {
    for (const p of m.data.pistes) {
      for (let i = 4; i < p.line.length - 4; i += 5) {
        const [x, z] = p.line[i]!;
        m.surface(x, z, s);
        expect(s.sdf).toBeGreaterThan(5);
        m.nearestPiste(x, z, hit);
        expect(hit.distance).toBe(0);
        if (hit.piste === p) expect(Math.abs(hit.lateral)).toBeLessThan(0.5);
      }
    }
  });

  it('bočni pomak je pozitivan udesno', () => {
    const p = m.data.pistes.find((q) => q.id === 'orlov')!;
    const a = p.line[80]!, b = p.line[82]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    const x = p.line[81]![0] - dz * 6, z = p.line[81]![1] + dx * 6;
    expect(m.nearestPiste(x, z, hit).lateral).toBeCloseTo(6, 0);
    expect(m.surface(x, z, s).lateral).toBeCloseTo(6, 0);
  });

  it('prepreke: potpun popis bez stabala na stazi', () => {
    const out: Obstacle[] = [];
    const t = m.raw.trees;
    for (let i = 0; i < t.length; i += 6 * 997) {
      const c = m.obstacles(t[i]!, t[i + 1]!, 0.5, out);
      expect(out.slice(0, c).some((o) => o.kind === 'tree' && Math.hypot(o.x - t[i]!, o.z - t[i + 1]!) < 0.01)).toBe(true);
    }
    for (const p of m.data.pistes) {
      for (const [x, z, w] of p.line) {
        const c = m.obstacles(x, z, w / 2 - 1.5, out);
        for (let k = 0; k < c; k++) expect(out[k]!.kind).not.toMatch(/tree|rock/);
      }
    }
  });

  it('skakaonica raste do ruba i ondje prestaje', () => {
    for (const k of m.data.kickers) {
      const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
      expect(kickerHeight(k, k.x - fx * 0.001, k.z - fz * 0.001)).toBeCloseTo(k.height, 2);
      expect(kickerHeight(k, k.x + fx * 0.01, k.z + fz * 0.01)).toBe(0);
      expect(m.height(k.x - fx * 0.01, k.z - fz * 0.01) - m.terrainHeight(k.x - fx * 0.01, k.z - fz * 0.01)).toBeCloseTo(k.height, 1);
    }
  });

  it('zapisane referentne vrijednosti odgovaraju izvedbi', () => {
    if (process.env['ZAPISI_PROVJERU']) writeFileSync(GOLDEN, `[\n${goldenPoints().map((g) => JSON.stringify(g)).join(',\n')}\n]\n`);
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden[];
    expect(golden).toHaveLength(200);
    const now = goldenPoints();
    golden.forEach((g, i) => { for (const k of ['x', 'z', 'h', 'nx', 'ny', 'nz', 'sdf', 'ice'] as const) expect(now[i]![k]).toBeCloseTo(g[k], 4); });
  });

  it('upit visine je brz', () => {
    let sum = 0;
    const t0 = performance.now();
    for (let i = 0; i < 1e6; i++) sum += m.height(((i * 7919) % 2900) - 1450, ((i * 104729) % 2900) - 1450);
    const us = (performance.now() - t0) / 1000;
    console.info(`height(): ${us.toFixed(3)} µs`);
    expect(sum).toBeGreaterThan(0);
    expect(us).toBeLessThan(1.5);
  });
});

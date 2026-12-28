/** Mala vlastita geometrija koju nije vrijedno držati u datoteci modela: užad, konop vučnice i jednostavni putnici. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { LiftData, LiftKind } from '../shared/mountain-types';

const ROPE_RADIUS: Record<LiftKind, number> = { chair: 0.024, gondola: 0.029, tbar: 0.012 };

/** Boja po vrhu; alfa 0 znači da dio noću svijetli. */
function paint(g: BufferGeometry, hex: number, alpha = 1): BufferGeometry {
  const c = new Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, alpha], i * 4);
  g.setAttribute('color', new BufferAttribute(a, 4));
  g.deleteAttribute('uv');
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, tilt = 0): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return paint(g.translate(x, y, z), hex);
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

/** Stojeći skijaš, oko 180 trokuta; boja primjerka množi cijeli model, zato je svijetla samo jakna. */
export function buildStandingRider(): BufferGeometry {
  const dark = 0x2a2f38;
  const jacket = 0xf2f2f2;
  return merge([
    box(0.09, 0.03, 1.68, -0.12, 0.015, -0.08, 0x3a3f46), box(0.09, 0.03, 1.68, 0.12, 0.015, -0.08, 0x3a3f46),
    box(0.12, 0.26, 0.28, -0.12, 0.16, 0, 0x1d2026), box(0.12, 0.26, 0.28, 0.12, 0.16, 0, 0x1d2026),
    box(0.15, 0.34, 0.18, -0.12, 0.44, -0.05, dark, 0.22), box(0.15, 0.34, 0.18, 0.12, 0.44, -0.05, dark, 0.22),
    box(0.17, 0.38, 0.2, -0.11, 0.74, -0.01, dark, -0.25), box(0.17, 0.38, 0.2, 0.11, 0.74, -0.01, dark, -0.25),
    box(0.42, 0.56, 0.26, 0, 1.16, 0, jacket, -0.12),
    box(0.11, 0.42, 0.12, -0.27, 1.14, -0.06, jacket, 0.5), box(0.11, 0.42, 0.12, 0.27, 1.14, -0.06, jacket, 0.5),
    paint(new SphereGeometry(0.135, 7, 5).translate(0, 1.58, -0.05), 0xd8d8d8),
    box(0.2, 0.08, 0.05, 0, 1.58, -0.17, 0x1a1a22),
  ]);
}

/** Skijaš na sjedalu: ishodište na jastuku pod zdjelicom, noge vise ispred ruba. */
export function buildSeatedRider(): BufferGeometry {
  const dark = 0x2a2f38;
  const jacket = 0xf2f2f2;
  return merge([
    box(0.09, 0.03, 1.68, -0.11, -0.49, -0.5, 0x3a3f46, 0.06), box(0.09, 0.03, 1.68, 0.11, -0.49, -0.5, 0x3a3f46, 0.06),
    box(0.12, 0.26, 0.27, -0.11, -0.35, -0.47, 0x1d2026), box(0.12, 0.26, 0.27, 0.11, -0.35, -0.47, 0x1d2026),
    box(0.14, 0.3, 0.15, -0.11, -0.1, -0.44, dark, -0.12), box(0.14, 0.3, 0.15, 0.11, -0.1, -0.44, dark, -0.12),
    box(0.16, 0.16, 0.5, -0.1, 0.08, -0.22, dark), box(0.16, 0.16, 0.5, 0.1, 0.08, -0.22, dark),
    box(0.42, 0.56, 0.25, 0, 0.37, 0.05, jacket, 0.1),
    box(0.11, 0.38, 0.12, -0.27, 0.4, -0.06, jacket, 0.7), box(0.11, 0.38, 0.12, 0.27, 0.4, -0.06, jacket, 0.7),
    paint(new SphereGeometry(0.135, 7, 5).translate(0, 0.8, 0.04), 0xd8d8d8),
    box(0.2, 0.08, 0.05, 0, 0.8, -0.08, 0x1a1a22),
  ]);
}

/** Stropna svjetiljka kabine; zadebljana prema dolje da se noću vidi i sa strane. */
export function buildCabinLamp(): BufferGeometry {
  return paint(new BoxGeometry(1.1, 0.09, 1.1).translate(0, -1.8, 0), 0xffd49a, 0);
}

/** Konop jedinične duljine prema +Y. */
export function buildCordGeometry(): BufferGeometry {
  return paint(new CylinderGeometry(0.011, 0.011, 1, 5, 1, true).translate(0, 0.5, 0), 0x23262b);
}

/**
 * Užad svih liftova u jednoj mreži: traka koju shader okreće kameri i širi do najmanje jedne točke zaslona.
 * `along` nosi smjer užeta, `side` stranu trake i polumjer.
 */
export function buildCableGeometry(lifts: readonly LiftData[]): BufferGeometry {
  const position: number[] = [];
  const along: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  for (const lift of lifts) {
    const pts = lift.loop;
    const n = pts.length;
    const radius = ROPE_RADIUS[lift.kind];
    const base = position.length / 3;
    for (let i = 0; i <= n; i++) {
      const p = pts[i % n]!;
      const a = pts[(i + n - 1) % n]!;
      const b = pts[(i + 1) % n]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
      for (const s of [-1, 1]) {
        position.push(p[0], p[1], p[2]);
        along.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l);
        side.push(s, radius);
      }
      if (i < n) {
        const v = base + i * 2;
        index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('along', new BufferAttribute(new Float32Array(along), 3));
  g.setAttribute('side', new BufferAttribute(new Float32Array(side), 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

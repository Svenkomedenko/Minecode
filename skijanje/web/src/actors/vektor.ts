/** Mala algebra bez alokacija i bez three.js tipova, da se računanje položaja može prepisati u GDScript. */
export interface V3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const quat = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 });

export function set(o: V3, x: number, y: number, z: number): V3 { o.x = x; o.y = y; o.z = z; return o; }
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export function smooth(v: number, lo: number, hi: number): number {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
}

export function cross(o: V3, a: V3, b: V3): V3 {
  return set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

export function mixTo(o: V3, x: number, y: number, z: number, t: number): V3 {
  return set(o, o.x + (x - o.x) * t, o.y + (y - o.y) * t, o.z + (z - o.z) * t);
}

export function normalize(o: V3): V3 {
  const l = Math.sqrt(dot(o, o));
  return l > 1e-9 ? set(o, o.x / l, o.y / l, o.z / l) : set(o, 0, 1, 0);
}

/** Uklanja iz `o` dio duž jediničnog `n` i vraća jedinični ostatak; ako ga nema, uzima zadani zamjenski smjer. */
export function reject(o: V3, n: V3, fx: number, fy: number, fz: number): V3 {
  const d = dot(o, n);
  set(o, o.x - n.x * d, o.y - n.y * d, o.z - n.z * d);
  if (dot(o, o) < 1e-8) {
    const e = fx * n.x + fy * n.y + fz * n.z;
    set(o, fx - n.x * e, fy - n.y * e, fz - n.z * e);
  }
  return normalize(o);
}

export function mul(o: Quat, a: Quat, b: Quat): Quat {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  o.w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  o.x = x; o.y = y; o.z = z;
  return o;
}

/** o = p + q · (x, y, z) */
export function transform(o: V3, p: V3, q: Quat, x: number, y: number, z: number): V3 {
  const tx = 2 * (q.y * z - q.z * y); const ty = 2 * (q.z * x - q.x * z); const tz = 2 * (q.x * y - q.y * x);
  return set(o, p.x + x + q.w * tx + q.y * tz - q.z * ty, p.y + y + q.w * ty + q.z * tx - q.x * tz, p.z + z + q.w * tz + q.x * ty - q.y * tx);
}

/** Zakret oko okomice (+ lijevo), zatim nagib udesno, zatim naprijed. */
export function euler(o: Quat, yaw: number, roll: number, forward: number): Quat {
  const cy = Math.cos(yaw / 2); const sy = Math.sin(yaw / 2);
  const cr = Math.cos(-roll / 2); const sr = Math.sin(-roll / 2);
  const cp = Math.cos(-forward / 2); const sp = Math.sin(-forward / 2);
  const x = sy * sr; const y = sy * cr; const z = cy * sr; const w = cy * cr;
  o.x = w * sp + x * cp; o.y = y * cp + z * sp; o.z = z * cp - y * sp; o.w = w * cp - x * sp;
  return o;
}

/** Kvaternion iz okomitih jediničnih osi y (gore) i z (natrag). */
export function fromAxes(o: Quat, y: V3, z: V3): Quat {
  const xx = y.y * z.z - y.z * z.y; const xy = y.z * z.x - y.x * z.z; const xz = y.x * z.y - y.y * z.x;
  const t = xx + y.y + z.z;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    o.w = s / 4; o.x = (y.z - z.y) / s; o.y = (z.x - xz) / s; o.z = (xy - y.x) / s;
  } else if (xx > y.y && xx > z.z) {
    const s = Math.sqrt(1 + xx - y.y - z.z) * 2;
    o.w = (y.z - z.y) / s; o.x = s / 4; o.y = (y.x + xy) / s; o.z = (z.x + xz) / s;
  } else if (y.y > z.z) {
    const s = Math.sqrt(1 + y.y - xx - z.z) * 2;
    o.w = (z.x - xz) / s; o.x = (y.x + xy) / s; o.y = s / 4; o.z = (z.y + y.z) / s;
  } else {
    const s = Math.sqrt(1 + z.z - xx - y.y) * 2;
    o.w = (xy - y.x) / s; o.x = (z.x + xz) / s; o.y = (z.y + y.z) / s; o.z = s / 4;
  }
  return o;
}

/** Normalizirana linearna interpolacija: za kratke prijelaze dovoljno točna i jeftina. */
export function nlerp(o: Quat, b: Quat, t: number): Quat {
  const s = o.x * b.x + o.y * b.y + o.z * b.z + o.w * b.w < 0 ? -t : t;
  const k = 1 - t;
  o.x = o.x * k + b.x * s; o.y = o.y * k + b.y * s; o.z = o.z * k + b.z * s; o.w = o.w * k + b.w * s;
  const l = Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z + o.w * o.w) || 1;
  o.x /= l; o.y /= l; o.z /= l; o.w /= l;
  return o;
}

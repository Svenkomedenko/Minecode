import type { KickerData, MogulField } from '../shared/mountain-types';

const TAU = Math.PI * 2;
/** Širina kosog ruba skakaonice (m). */
const SHOULDER = 0.4;

/**
 * Grbe: osi polja su lokalni X (udesno) i Z (natrag) zakrenuti za `rot` kao rotation.y.
 * h = amp · f · sin(2πu/λ) · sin(2πv/λ), f = smoothstep(min(1, 2,5·(1 - q))), q = (u/rx)² + (v/rz)².
 */
export function mogulHeight(fields: readonly MogulField[], x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < fields.length; i++) {
    const m = fields[i]!;
    const dx = x - m.x, dz = z - m.z;
    const r = m.rx > m.rz ? m.rx : m.rz;
    if (dx * dx + dz * dz >= r * r) continue;
    const c = Math.cos(m.rot), s = Math.sin(m.rot);
    const u = dx * c - dz * s, v = dx * s + dz * c;
    const q = (u / m.rx) ** 2 + (v / m.rz) ** 2;
    if (q >= 1) continue;
    const t = Math.min(1, 2.5 * (1 - q));
    h += m.amp * t * t * (3 - 2 * t) * Math.sin((TAU * u) / m.wavelength) * Math.sin((TAU * v) / m.wavelength);
  }
  return h;
}

/**
 * Visina skakaonice iznad terena. a = put uzduž smjera vožnje (-length..0, rub u 0), b = bočno.
 * h = height · t², t = 1 + a/length; zadnjih 0,4 m sa svake strane linearno pada na nulu.
 */
export function kickerHeight(k: KickerData, x: number, z: number): number {
  const dx = x - k.x, dz = z - k.z;
  if (dx * dx + dz * dz > k.length * k.length + k.width * k.width) return 0;
  const c = Math.cos(k.heading), s = Math.sin(k.heading);
  const a = -dx * s - dz * c;
  const side = k.width / 2 - Math.abs(dx * c - dz * s);
  if (a > 0 || a < -k.length || side <= 0) return 0;
  const t = 1 + a / k.length;
  return k.height * t * t * Math.min(1, side / SHOULDER);
}

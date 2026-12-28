/** Privremeni liftovi dok ne stigne planina.json. */
import type { LiftData, LiftKind, LiftTower } from '../shared/mountain-types';
export function mockHeight(_x: number, z: number): number {
  const t = Math.max(0, Math.min(1, (400 - z) / 800));
  return 1250 + 260 * t * t * (3 - 2 * t) + Math.sin(z * 0.02) * 3 * Math.min(1, t * 8, (1 - t) * 8);
}
const P: Record<LiftKind, [number, number, number, number, number, number, number, number]> = {
  chair: [5, 1, 30, 4, 2.6, 4.1, 9, 60], gondola: [5, 0.35, 60, 8, 3, 4.1, 10, 80], tbar: [2.8, 2.8, 14, 2, 1.2, 3.6, 3.6, 40],
};
export function mockLift(kind: LiftKind, x0: number): LiftData {
  const [lineSpeed, stationSpeed, spacing0, seats, R, hs, hl, span] = P[kind];
  const zb = 430, zt = -430;
  const loop: [number, number, number][] = [];
  const towers: LiftTower[] = [];
  const zs: number[] = [zb - 16];
  for (let z = zb - 16 - span; z > zt + 16 + span / 2; z -= span) zs.push(z);
  zs.push(zt + 16);
  const ys = zs.map((z, i) => mockHeight(x0, z) + (i === 0 || i === zs.length - 1 ? hs : hl));
  zs.forEach((z, i) => { if (i > 0 && i < zs.length - 1) towers.push({ x: x0, y: mockHeight(x0, z), z, height: hl, heading: 0 }); });
  const up: [number, number][] = [[zb, ys[0]!]];
  for (let i = 0; i < zs.length - 1; i++) {
    const n = 16;
    for (let k = 0; k < n; k++) {
      const f = k / n;
      up.push([zs[i]! + (zs[i + 1]! - zs[i]!) * f, ys[i]! + (ys[i + 1]! - ys[i]!) * f - 4 * f * (1 - f) * span * 0.02]);
    }
  }
  up.push([zt + 16, ys[ys.length - 1]!], [zt + 4, ys[ys.length - 1]!], [zt, ys[ys.length - 1]!]);
  for (const [z, y] of up) loop.push([x0 + R, y, z]);
  for (let a = 1; a <= 12; a++) loop.push([x0 + R * Math.cos((a / 12) * Math.PI), up[up.length - 1]![1], zt - R * Math.sin((a / 12) * Math.PI)]);
  for (const [z, y] of [...up].reverse()) loop.push([x0 - R, y, z]);
  for (let a = 1; a <= 12; a++) loop.push([x0 - R * Math.cos((a / 12) * Math.PI), up[0]![1], zb + R * Math.sin((a / 12) * Math.PI)]);
  let len = 0, unloadAt = 0;
  for (let i = 1; i < loop.length; i++) {
    const a = loop[i - 1]!, b = loop[i]!;
    len += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (b[0] === x0 + R && b[2] === zt + 4) unloadAt = len;
  }
  const p = (x: number, z: number, heading: number) => ({ x, y: mockHeight(x, z), z, heading });
  return {
    id: kind, kind, name: { hr: kind, en: kind }, loop, unloadAt, loopLength: len, lineSpeed, stationSpeed,
    spacing: len / Math.round(len / spacing0), seats, bullwheelRadius: R, towers,
    bottomStation: p(x0, zb, 0), topStation: p(x0, zt, 0),
    queue: p(x0 + R + 3, zb + 9, 0), board: p(x0 + R, zb, 0), exit: p(x0 + R + 7, zt - 4, -Math.PI / 2 - 0.6),
  };
}

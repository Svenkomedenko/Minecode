import type { Vec3 } from '../shared';

/** Provjerava vektor iz spremljenih podataka. */
export function toVec(value: unknown): Vec3 | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y, z } = value as Partial<Record<keyof Vec3, unknown>>;
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null;
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
}

export const toAmount = (value: unknown, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback;

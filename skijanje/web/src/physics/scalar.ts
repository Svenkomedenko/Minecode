export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Glatki prijelaz 0..1 između a i b (3t² - 2t³). */
export function smooth(v: number, a: number, b: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Kut sveden na (-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r > Math.PI) r -= 2 * Math.PI;
  else if (r <= -Math.PI) r += 2 * Math.PI;
  return r;
}

/** Ulaz igrača: neispravne vrijednosti (NaN) postaju 0 da nikad ne dođu u jednadžbe. */
export function cleanInput(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? clamp(v, lo, hi) : 0;
}

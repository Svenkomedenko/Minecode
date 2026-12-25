/** Determinističke pseudoslučajne funkcije. Za sve što ovisi o seedu ne koristiti Math.random. */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bitni hash cijelih koordinata i seeda. */
export function hash3(seed: number, x: number, y: number, z: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ Math.imul(x | 0, 0x27d4eb2d), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ Math.imul(y | 0, 0x165667b1), 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ Math.imul(z | 0, 0x9e3779b1), 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Pretvara tekst koji je upisao igrač u brojčani seed; broj ostaje broj. */
export function parseSeed(text: string): number {
  const t = text.trim();
  if (/^-?\d{1,10}$/.test(t)) return Number(t) | 0;
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return h | 0;
}

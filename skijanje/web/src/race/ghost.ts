import type { GhostTrack, RaceSnapshot, SkierState } from '../shared/contracts';
import { clamp, wrapAngle } from './util';

/** Uzoraka u sekundi i brojeva po uzorku: x, y, z, heading, lean, tuck. */
export const GHOST_RATE = 10;
const STRIDE = 6;
/** Pet minuta; dulja se vožnja više ne snima, a rekord takve duljine ionako nema smisla. */
const MAX_SAMPLES = 300 * GHOST_RATE;

export class GhostRecorder {
  private readonly data = new Float32Array(MAX_SAMPLES * STRIDE);
  private count = 0;

  sample(elapsed: number, s: SkierState): void {
    while (this.count < MAX_SAMPLES && elapsed >= this.count / GHOST_RATE) {
      const o = this.count * STRIDE;
      this.data[o] = s.pos.x; this.data[o + 1] = s.pos.y; this.data[o + 2] = s.pos.z;
      this.data[o + 3] = s.heading; this.data[o + 4] = s.lean; this.data[o + 5] = s.tuck;
      this.count++;
    }
  }

  track(raceId: string, time: number): GhostTrack {
    return { raceId, time, samples: this.data.slice(0, this.count * STRIDE) };
  }
}

export function playGhost(g: GhostTrack, elapsed: number, out: NonNullable<RaceSnapshot['ghost']>): void {
  const n = Math.floor(g.samples.length / STRIDE);
  if (n === 0) return;
  const f = clamp(elapsed * GHOST_RATE, 0, n - 1);
  const i = Math.min(Math.floor(f), Math.max(0, n - 2));
  const t = n > 1 ? f - i : 0;
  const a = i * STRIDE; const b = Math.min(n - 1, i + 1) * STRIDE;
  const v = (k: number): number => g.samples[a + k] ?? 0;
  const mix = (k: number): number => v(k) + ((g.samples[b + k] ?? 0) - v(k)) * t;
  out.pos.x = mix(0); out.pos.y = mix(1); out.pos.z = mix(2);
  out.heading = wrapAngle(v(3) + wrapAngle((g.samples[b + 3] ?? 0) - v(3)) * t);
  out.lean = mix(4); out.tuck = mix(5);
}

import type { Quality } from '../shared/contracts';

export interface QualityLevel {
  readonly name: Quality;
  /** Razina u shaderima: 0 bez iskrica. */
  readonly shader: number;
  readonly maxPixelRatio: number;
  /** Udaljenost do koje vrijedi najfinija mreža terena. */
  readonly lodBase: number;
  readonly scatter: number;
  readonly shadowSize: number;
  readonly shadowRadius: number;
  readonly post: boolean;
}

export const LEVELS: Record<Quality, QualityLevel> = {
  low: { name: 'low', shader: 0, maxPixelRatio: 1.25, lodBase: 42, scatter: 0.55, shadowSize: 1024, shadowRadius: 36, post: false },
  medium: { name: 'medium', shader: 1, maxPixelRatio: 1.5, lodBase: 58, scatter: 1, shadowSize: 2048, shadowRadius: 52, post: false },
  high: { name: 'high', shader: 1, maxPixelRatio: 2, lodBase: 80, scatter: 1.4, shadowSize: 2048, shadowRadius: 60, post: true },
};

const ORDER: readonly Quality[] = ['low', 'medium', 'high'];
const SCALES = [1, 0.85, 0.72, 0.6];

/**
 * Prilagodba prema izmjerenom trajanju okvira. Prvo se smanjuje razlučivost, tek zatim razina.
 * Povratak naviše je spor i ograničen da slika ne bi titrala između dviju razina.
 */
export class QualityController {
  level: QualityLevel;
  scale = 1;
  private auto: boolean;
  private step = 0;
  private sum = 0;
  private frames = 0;
  private good = 0;
  private raises = 0;
  private warmup = 2;

  constructor(q: Quality | 'auto') {
    this.auto = q === 'auto';
    this.level = LEVELS[q === 'auto' ? QualityController.guess() : q];
  }

  private static guess(): Quality {
    return matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) < 4 ? 'low' : 'medium';
  }

  set(q: Quality | 'auto'): void {
    this.auto = q === 'auto';
    this.level = LEVELS[q === 'auto' ? QualityController.guess() : q];
    this.step = 0; this.scale = 1; this.raises = 0; this.warmup = 2; this.sum = 0; this.frames = 0; this.good = 0;
  }

  /** Vraća true kad se razina ili razlučivost promijenila. */
  sample(dt: number): boolean {
    // Pauza ili skrivena kartica nisu mjera brzine.
    if (!this.auto || dt > 0.24) return false;
    if (this.warmup > 0) { this.warmup -= dt; return false; }
    this.sum += dt; this.frames++;
    if (this.sum < 1.2) return false;
    const ms = (this.sum / this.frames) * 1000;
    this.sum = 0; this.frames = 0;
    if (ms > 21) {
      this.good = 0;
      return this.lower(ms > 40 ? 2 : 1);
    }
    if (ms < 17.4 && ++this.good >= 6 && this.raises < 3) {
      this.good = 0;
      this.raises++;
      return this.raise();
    }
    return false;
  }

  private lower(by: number): boolean {
    const i = ORDER.indexOf(this.level.name);
    if (this.step + by < SCALES.length) this.step += by;
    else if (i > 0) { this.level = LEVELS[ORDER[i - 1] as Quality]; this.step = 1; }
    else if (this.step < SCALES.length - 1) this.step = SCALES.length - 1;
    else return false;
    this.scale = SCALES[this.step] as number;
    this.warmup = 0.6;
    return true;
  }

  private raise(): boolean {
    const i = ORDER.indexOf(this.level.name);
    if (this.step > 0) this.step--;
    else if (i < 1) this.level = LEVELS[ORDER[i + 1] as Quality];
    else return false;
    this.scale = SCALES[this.step] as number;
    this.warmup = 0.6;
    return true;
  }
}

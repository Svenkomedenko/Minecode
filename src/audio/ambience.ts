import type { AudioEngine } from './engine';

const TICK = 0.5;
/** Prirodni mol bez polustepena: slučajan slijed uvijek zvuči mirno. */
const SCALE = [146.83, 174.61, 196, 220, 261.63, 293.66, 349.23, 392];

const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** Vjetar, daleka grmljavina i rijetka tiha glazba. */
export class Ambience {
  private low: ReturnType<AudioEngine['loop']> = null;
  private whistle: ReturnType<AudioEngine['loop']> = null;
  private clock = 0;
  private wait = 0;
  private thunder = between(20, 50);
  private music = between(4, 9);

  constructor(private readonly engine: AudioEngine) {}

  /** Poziva se jednom, čim je zvuk otključan. */
  start(): void {
    this.low = this.engine.loop('lowpass', 420, 0.6);
    this.whistle = this.engine.loop('bandpass', 900, 5);
  }

  update(dt: number, night: boolean, submerged: boolean, inGame: boolean): void {
    if (!this.engine.running) return;
    this.clock += dt;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = TICK;
      this.blow(night, submerged);
    }
    this.thunder -= dt;
    if (this.thunder <= 0) {
      this.thunder = night ? between(25, 70) : between(80, 200);
      if (inGame) this.rumble();
    }
    this.music -= dt;
    if (this.music <= 0) this.music = this.phrase(night) + between(40, 95);
  }

  private blow(night: boolean, submerged: boolean): void {
    const t = this.clock;
    // Zbroj sporih valova različitih perioda ne ponavlja se čujno.
    const gust = 0.5 + 0.28 * Math.sin(t * 0.21) + 0.22 * Math.sin(t * 0.077 + 2);
    this.low?.set((submerged ? 0.5 : 0.16) + gust * 0.2, (night ? 260 : 420) + gust * 260);
    this.whistle?.set(submerged ? 0 : (night ? 0.055 : 0.02) * gust, (night ? 620 : 980) + gust * 380);
  }

  private rumble(): void {
    const v = this.engine.voice(between(0.35, 0.8), 'ambient', false, between(-0.7, 0.7));
    v?.noise({ filter: 'lowpass', from: 420, to: 60, length: 0.8, attack: 0.05, gain: 0.5 })
      .noise({ filter: 'lowpass', from: 170, to: 45, at: 0.3, length: 3.6, attack: 0.7, gain: 0.8 });
  }

  /** Svira kratku frazu i vraća njezino trajanje. */
  private phrase(night: boolean): number {
    const notes = 4 + Math.floor(Math.random() * 5);
    const octave = night ? 0.5 : 1;
    const v = this.engine.voice(0.5, 'music', true);
    if (!v) return 0;
    let at = 0;
    let step = Math.floor(Math.random() * SCALE.length);
    v.tone({ type: 'triangle', from: SCALE[0]! / 2, length: notes * 1.1 + 3, attack: 2, gain: 0.12 });
    for (let i = 0; i < notes; i++) {
      const f = SCALE[step]! * octave;
      v.tone({ from: f, at, length: 2.6, attack: 0.04, gain: 0.24 }).tone({ type: 'triangle', from: f * 2, at, length: 1.1, attack: 0.02, gain: 0.05 });
      at += Math.random() < 0.3 ? 1.7 : 0.85;
      step = Math.min(SCALE.length - 1, Math.max(0, step + Math.floor(between(-2, 3))));
    }
    return at + 3;
  }
}

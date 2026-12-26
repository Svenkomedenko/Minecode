import type { AudioEngine, Voice } from './engine';

/** Takt u sekundama; polagan, da glazba ostane pozadina. */
const BAR = 7.2;
/** Sljedeći takt zakazuje se unaprijed, pa ga spor okvir ne može pomaknuti. */
const AHEAD = 0.4;
const BARS_PER_SONG = 12;

const semitone = (n: number): number => 146.83 * 2 ** (n / 12);

interface Mood {
  /** Akordi kao polustepeni od D3: bas, zatim gornji glasovi. */
  readonly chords: readonly (readonly number[])[];
  /** Ljestvica napjeva bez polustepena, pa svaki ton pristaje uz svaki akord. */
  readonly scale: readonly number[];
  readonly density: number;
  readonly brightness: number;
}

const DAY: Mood = {
  chords: [[-12, 7, 14, 16], [-3, 4, 12, 16], [-7, 5, 9, 16], [-5, 7, 14, 19]],
  scale: [12, 14, 16, 19, 21, 24, 26, 28],
  density: 0.72,
  brightness: 1,
};
const NIGHT: Mood = {
  chords: [[-15, 0, 4, 12], [-7, 0, 9, 12], [-10, 5, 9, 14], [-17, 7, 11, 14]],
  scale: [0, 2, 4, 7, 9, 12, 14],
  density: 0.42,
  brightness: 0.55,
};

const between = (a: number, b: number): number => a + Math.random() * (b - a);

/** Mirna glazba bez kraja: meki akordi, dubok bas i napjev koji ponavlja i mijenja kratak motiv. */
export class Music {
  private next = -1;
  private bar = 0;
  private motif: { step: number; beat: number }[] = [];
  private center = 3;

  constructor(private readonly engine: AudioEngine) {}

  update(night: boolean): void {
    const now = this.engine.time;
    // Nakon stanke ili prekida zvuka svira se od sada, a ne svi propušteni taktovi odjednom.
    if (this.next < now) this.next = now + 0.1;
    if (this.next - now > AHEAD) return;
    this.play(night ? NIGHT : DAY, this.next - now);
    this.bar++;
    // Kratka tišina između pjesama, da se uho odmori i čuje vjetar.
    this.next += BAR + (this.bar % BARS_PER_SONG === 0 ? between(8, 16) : 0);
  }

  private play(mood: Mood, at: number): void {
    const v = this.engine.voice(0.9, 'music', true);
    if (!v) return;
    const chord = mood.chords[this.bar % mood.chords.length]!;
    chord.forEach((n, i) => {
      if (i === 0) {
        const shape = { at, attack: 1.2, hold: BAR - 3, length: BAR + 1.5 };
        // Zvučnik mobitela ne prenosi najdublji ton, pa ga oktava iznad čini čujnim.
        v.tone({ ...shape, from: semitone(n), gain: 0.18 }).tone({ ...shape, type: 'triangle', from: semitone(n) * 2, gain: 0.05 });
      }
      else this.pad(v, semitone(n), at + i * 0.12, mood.brightness);
    });
    if (this.bar % 4 === 0) this.compose();
    for (const { step, beat } of this.motif) {
      if (Math.random() > mood.density) continue;
      // Ponavljanje s malim pomakom drži napjev prepoznatljivim, a ne jednoličnim.
      const shift = this.bar % 4 === 2 ? 1 : this.bar % 4 === 3 ? -1 : 0;
      const i = Math.min(mood.scale.length - 1, Math.max(0, step + shift));
      this.pluck(v, semitone(mood.scale[i]!), at + beat * (BAR / 8) + between(0, 0.03), mood.brightness);
    }
  }

  /** Dva blago razgođena izvora daju toplinu bez dodatnih učinaka. */
  private pad(v: Voice, f: number, at: number, brightness: number): void {
    const shape = { at, attack: 2.4, hold: BAR - 4, length: BAR + 2 };
    v.tone({ ...shape, from: f * 0.9985, gain: 0.075 });
    v.tone({ ...shape, type: 'triangle', from: f * 1.0015, gain: 0.05 * brightness });
  }

  private pluck(v: Voice, f: number, at: number, brightness: number): void {
    const gain = between(0.1, 0.16);
    v.tone({ from: f, at, attack: 0.012, length: 2.4, gain });
    v.tone({ from: f * 2, at, attack: 0.008, length: 1.1, gain: gain * 0.28 * brightness });
    v.tone({ from: f * 3, at, attack: 0.005, length: 0.45, gain: gain * 0.1 * brightness });
  }

  private compose(): void {
    this.motif = [];
    this.center = Math.min(5, Math.max(2, this.center + Math.round(between(-1.4, 1.4))));
    let step = this.center;
    for (const beat of [0, 1.5, 3, 4, 5.5, 6.5]) {
      if (beat > 0 && Math.random() < 0.25) continue;
      this.motif.push({ step, beat });
      step += Math.round(between(-1.6, 1.6));
      // Napjev se vraća prema sredini, pa ne bježi u krajnje visine.
      if (Math.abs(step - this.center) > 2) step = this.center;
    }
  }
}

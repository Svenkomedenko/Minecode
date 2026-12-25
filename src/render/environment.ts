import { NIGHT_END, NIGHT_START } from '../shared';

/** Boje su linearne (kvadrat sRGB vrijednosti), kao i računanje svjetla u sjenčarima. */
export type Rgb3 = [number, number, number];

const lin = (hex: string, k = 1): Rgb3 => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number): number => (v / 255) ** 2 * k;
  return [c((n >> 16) & 255), c((n >> 8) & 255), c(n & 255)];
};

interface Key {
  t: number;
  zenith: Rgb3;
  horizon: Rgb3;
  /** Obasjani vrhovi i dubina mora oluje. */
  sea: Rgb3;
  deep: Rgb3;
  sun: Rgb3;
  /** Raspršeno svjetlo odozgo i odbijeno odozdo. */
  ambient: Rgb3;
  bounce: Rgb3;
  halo: Rgb3;
  stars: number;
}

const key = (t: number, zenith: string, horizon: string, sea: string, deep: string, sun: Rgb3, ambient: Rgb3, bounce: Rgb3, halo: Rgb3, stars: number): Key =>
  ({ t, zenith: lin(zenith), horizon: lin(horizon), sea: lin(sea), deep: lin(deep), sun, ambient, bounce, halo, stars });

const DAWN = key(0, '#4c62a0', '#f0a68f', '#c79aa5', '#4d4a72', lin('#ffb48c', 0.55), lin('#a9a4c8', 0.62), lin('#d8938c', 0.4), lin('#ff9a68', 0.8), 0.12);
const MOON: Rgb3 = [0.05, 0.075, 0.12];
const NIGHT_AMB: Rgb3 = [0.105, 0.145, 0.255];
const NIGHT_BOUNCE: Rgb3 = [0.05, 0.075, 0.12];
const NONE: Rgb3 = [0, 0, 0];

const KEYS: readonly Key[] = [
  DAWN,
  key(0.07, '#3d8dbd', '#f3dfc4', '#c9d3d6', '#5a7391', lin('#ffe2b8', 0.72), lin('#c3d4e2', 0.62), lin('#c9b9ac', 0.42), lin('#ffd9a0', 0.4), 0),
  key(0.25, '#2b8bb8', '#d6ebe4', '#d3e2e4', '#5b86a0', lin('#fff3d6', 0.82), lin('#d0e4ee', 0.62), lin('#b9cdd0', 0.42), lin('#fff2c8', 0.22), 0),
  key(0.46, '#3486b4', '#ecdfc6', '#d8d6cd', '#5f7c96', lin('#ffe9bd', 0.78), lin('#cbdae4', 0.62), lin('#cdbfa9', 0.42), lin('#ffd792', 0.4), 0),
  key(0.55, '#47609f', '#f6b775', '#d9a58d', '#58507c', lin('#ffbf78', 0.72), lin('#b3add0', 0.6), lin('#d99a78', 0.4), lin('#ff9c4c', 0.9), 0.05),
  key(NIGHT_START, '#2c3270', '#dd6f64', '#8c5f84', '#362f5e', lin('#ff8a5c', 0.22), lin('#7f7bb4', 0.5), lin('#94607c', 0.35), lin('#ff6a48', 0.7), 0.45),
  key(0.65, '#121944', '#3c5488', '#3b4f7c', '#171c3c', MOON, NIGHT_AMB, NIGHT_BOUNCE, NONE, 1),
  key(0.9, '#10183f', '#345180', '#35507a', '#151b3a', MOON, NIGHT_AMB, NIGHT_BOUNCE, NONE, 1),
  key(NIGHT_END, '#28356e', '#a9708f', '#6e6090', '#2c2c58', lin('#ff9a80', 0.12), lin('#7a80b8', 0.48), lin('#8a6484', 0.32), lin('#ff8a68', 0.45), 0.55),
  { ...DAWN, t: 1 },
];

const FIELDS = ['zenith', 'horizon', 'sea', 'deep', 'sun', 'ambient', 'bounce', 'halo'] as const;

/** Sunce je iznad obzora od SUNRISE do SUNSET, a noć pada tek kada zađe. */
const SUNRISE = NIGHT_END + 0.015;
const SUNSET = NIGHT_START + 0.005;
const DAY_SPAN = 1 - SUNRISE + SUNSET;

/** Stanje neba u trenutku dana. update() piše u iste nizove, bez alokacija. */
export class DayCycle {
  readonly zenith: Rgb3 = [0, 0, 0];
  readonly horizon: Rgb3 = [0, 0, 0];
  readonly sea: Rgb3 = [0, 0, 0];
  readonly deep: Rgb3 = [0, 0, 0];
  readonly sun: Rgb3 = [0, 0, 0];
  readonly ambient: Rgb3 = [0, 0, 0];
  readonly bounce: Rgb3 = [0, 0, 0];
  readonly halo: Rgb3 = [0, 0, 0];
  readonly sunDir: Rgb3 = [0, 1, 0];
  readonly moonDir: Rgb3 = [0, 1, 0];
  /** Smjer izravnog svjetla: sunce danju, veći mjesec noću. */
  readonly lightDir: Rgb3 = [0, 1, 0];
  stars = 0;

  update(time: number): void {
    const t = ((time % 1) + 1) % 1;
    let k = 0;
    while (k < KEYS.length - 2 && KEYS[k + 1]!.t <= t) k++;
    const a = KEYS[k]!, b = KEYS[k + 1]!;
    const f = (t - a.t) / (b.t - a.t);
    for (const name of FIELDS) for (let c = 0; c < 3; c++) this[name][c] = a[name][c]! + (b[name][c]! - a[name][c]!) * f;
    this.stars = a.stars + (b.stars - a.stars) * f;

    const since = (t - SUNRISE + 1) % 1;
    const day = since < DAY_SPAN;
    const angle = day ? (since / DAY_SPAN) * Math.PI : Math.PI + ((since - DAY_SPAN) / (1 - DAY_SPAN)) * Math.PI;
    direction(this.sunDir, angle, 0.42);
    direction(this.moonDir, angle + Math.PI, -0.5);
    const from = day ? this.sunDir : this.moonDir;
    for (let c = 0; c < 3; c++) this.lightDir[c] = from[c]!;
  }
}

function direction(out: Rgb3, angle: number, tilt: number): void {
  const l = Math.hypot(1, tilt);
  out[0] = Math.cos(angle) / l;
  out[1] = Math.sin(angle) / l;
  out[2] = tilt / l;
}

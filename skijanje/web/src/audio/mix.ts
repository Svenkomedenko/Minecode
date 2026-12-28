import type { Conditions, LiftPhase, SkierMode } from '../shared/contracts';
import type { LiftKind } from '../shared/mountain-types';

/**
 * Preslikavanje stanja vožnje u jačine i brzine petlji. Bez WebAudio tipova: isti račun nalazi se i u VR izdanju,
 * pa svaku promjenu ovdje treba prenijeti i onamo.
 */

/** Nazivi datoteka; redoslijed određuje indeks u poljima `gain` i `rate`. */
export const LOOPS = [
  'klizanje', 'rezanje', 'struganje', 'struganje-led', 'prsic', 'plug',
  'vjetar-blag', 'vjetar-jak', 'brzina', 'oluja', 'postaja', 'gondola', 'selo',
] as const;

export const enum Loop { Glide, Carve, Skid, Ice, Powder, Wedge, WindSoft, WindStrong, Rush, Storm, Station, Gondola, Village }

export interface MixInput {
  /** m/s. */
  speed: number;
  groomed: number; powder: number; ice: number; rock: number;
  skid: number; carve: number; wedge: number; tuck: number;
  /** Okomito opterećenje u g. */
  load: number;
  mode: SkierMode;
  airTime: number;
  /** Nadmorska visina (m). */
  altitude: number;
  conditions: Conditions;
  liftPhase: LiftPhase;
  liftKind: LiftKind | null;
  liftDistance: number;
  paused: boolean;
  menu: boolean;
}

export interface Mix {
  readonly gain: Float32Array;
  readonly rate: Float32Array;
  /** Niskopropusni filtar snijega i zraka (Hz). */
  snowCutoff: number;
  airCutoff: number;
}

export const createMix = (): Mix => ({
  gain: new Float32Array(LOOPS.length), rate: new Float32Array(LOOPS.length).fill(1), snowCutoff: 8000, airCutoff: 12000,
});

const VILLAGE_TOP = 1300;
const VILLAGE_FLOOR = 1215;
const STATION_RANGE = 48;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number, lo: number, hi: number): number => { const t = clamp01((x - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
const mixTo = (a: number, b: number, t: number): number => a + (b - a) * t;

export function computeMix(s: MixInput, out: Mix): Mix {
  const g = out.gain;
  const r = out.rate;
  g.fill(0);

  const v = s.speed;
  const pace = clamp01(v / 28);
  r[Loop.Glide] = 0.8 + 0.5 * pace;
  r[Loop.Carve] = 0.84 + 0.3 * pace + 0.08 * clamp01(s.load - 1);
  r[Loop.Skid] = 0.8 + 0.4 * pace;
  r[Loop.Ice] = 0.86 + 0.28 * pace - 0.18 * clamp01(s.rock);
  r[Loop.Powder] = 0.8 + 0.4 * pace;
  r[Loop.Wedge] = 0.82 + 0.35 * pace;
  r[Loop.WindSoft] = 1; r[Loop.Storm] = 1; r[Loop.Gondola] = 1; r[Loop.Village] = 1;
  r[Loop.WindStrong] = 0.85 + 0.35 * pace;
  r[Loop.Rush] = 0.82 + 0.45 * pace;
  r[Loop.Station] = s.liftPhase === 'riding' ? 1.04 : 1;
  // Spora skija zvuči tupo, brza oštro; bez filtra bi tiho klizanje bilo samo stišana verzija brzog.
  out.snowCutoff = 2200 + 14000 * smooth(v, 1, 20);
  out.airCutoff = 14000;

  if (s.menu) {
    g[Loop.WindSoft] = 0.45; g[Loop.Village] = 0.5;
    if (s.conditions === 'snow') g[Loop.Storm] = 0.15;
    return out;
  }
  if (s.paused) return out;

  const riding = s.liftPhase === 'riding' || s.liftPhase === 'unloading';
  const cabin = riding && s.liftKind === 'gondola';
  const onLift = s.mode === 'lift';
  const towed = onLift && riding && s.liftKind === 'tbar';

  // -------- snijeg
  if (s.mode === 'ski' || s.mode === 'fallen' || towed) {
    const contact = Math.sqrt(clamp01(s.load / 1.4)) * 1.12;
    const powder = clamp01(s.powder);
    const ice = clamp01(s.ice) * (1 - powder);
    const firm = 1 - powder - ice;
    if (s.mode === 'fallen') {
      // Tijelo klizi po snijegu: mek šum bez rubnika.
      const slide = smooth(v, 0.5, 9);
      g[Loop.Skid] = 0.45 * slide * (firm + ice);
      g[Loop.Powder] = 0.7 * slide;
    } else if (v > 0.15 || towed) {
      const move = towed ? 0.35 : (1 - Math.exp(-v / 6)) * smooth(v, 0.15, 1.2);
      const skid = towed ? 0 : clamp01(s.skid) * smooth(v, 1, 9);
      const carve = towed ? 0 : clamp01(s.carve) * smooth(v, 3, 13);
      const wedge = clamp01(s.wedge) * smooth(v, 0.5, 6);
      const press = mixTo(0.75, 1.2, clamp01((s.load - 0.6) / 1.6));
      g[Loop.Glide] = contact * move * (firm + 0.6 * ice + 0.12 * powder) * (1 - 0.45 * Math.max(skid, carve));
      g[Loop.Carve] = contact * press * carve * (firm + 0.45 * ice + 0.15 * powder) * (1 - 0.6 * skid);
      g[Loop.Skid] = contact * press * skid * (firm + 0.25 * ice + 0.2 * powder);
      g[Loop.Ice] = contact * press * Math.max(ice * Math.max(skid, 0.4 * carve, 0.6 * wedge), clamp01(s.rock) * move);
      g[Loop.Powder] = contact * powder * move * (0.6 + 0.5 * Math.max(skid, carve));
      g[Loop.Wedge] = contact * wedge * (1 - 0.8 * powder) * (1 - 0.6 * skid);
    }
  }

  // -------- zrak: glasnoća raste s kvadratom brzine kao i sam otpor
  const storm = s.conditions === 'snow' ? 1 : 0;
  const calm = s.conditions === 'night' ? 0.3 : 0.4;
  const air = s.mode === 'air' ? smooth(s.airTime, 0.08, 0.7) : 0;
  const q = clamp01((v / 31) * (v / 31));
  const shelter = cabin ? 0.18 : 1;
  const flow = onLift ? 0 : q;
  g[Loop.WindSoft] = shelter * (1 - 0.5 * storm) * (calm + (onLift ? 0.2 : 0.45 * smooth(v, 2, 12))) * (1 - 0.55 * flow);
  g[Loop.WindStrong] = shelter * clamp01(0.95 * flow + 0.3 * air + 0.12 * storm);
  g[Loop.Rush] = onLift ? 0 : clamp01(Math.pow(smooth(v, 9, 33), 1.3) * (0.85 + 0.15 * clamp01(s.tuck)) + 0.12 * air);
  g[Loop.Storm] = shelter * storm * 0.75;
  if (cabin) out.airCutoff = 750;

  // -------- žičara i selo
  const near = clamp01(1 - s.liftDistance / STATION_RANGE);
  let station = near * near;
  // U vožnji je najbliži izvor obično stup, a ne pogon postaje.
  if (s.liftPhase === 'riding') station *= 0.35;
  else if (onLift) station = Math.max(station, 0.7);
  g[Loop.Station] = station * (cabin ? 0.5 : 1);
  g[Loop.Gondola] = cabin ? 1 : 0;
  g[Loop.Village] = (1 - smooth(s.altitude, VILLAGE_FLOOR, VILLAGE_TOP)) * (1 - 0.7 * storm) * (1 - 0.8 * flow) * (cabin ? 0.3 : 1);
  return out;
}

/** Vremenska konstanta prijelaza (s): snijeg prati skije, zrak i okolina teku sporo. */
export function loopTau(loop: number, rising: boolean): number {
  if (loop <= Loop.Wedge) return rising ? 0.045 : 0.09;
  if (loop <= Loop.Rush) return rising ? 0.18 : 0.3;
  return 0.5;
}

// ---------------------------------------------------------------- glazba

export type MusicContext = 'menu' | 'free' | 'race' | 'none';
export type Playlist = 'menu' | 'free' | 'race' | 'night';

/** Slobodna vožnja traje najdulje pa se skladbe izmjenjuju da se ista ne vrti pola sata. */
export const PLAYLISTS: Record<Playlist, readonly string[]> = {
  menu: ['glazba-izbornik'],
  free: ['glazba-voznja', 'glazba-izbornik', 'glazba-voznja', 'glazba-noc'],
  race: ['glazba-utrka'],
  night: ['glazba-noc', 'glazba-izbornik'],
};

/** Žičara i noć imaju mirniju glazbu; utrka i izbornik uvijek zadržavaju svoju. */
export function pickPlaylist(context: MusicContext, conditions: Conditions, liftSeconds: number): Playlist | null {
  if (context === 'none') return null;
  if (context !== 'free') return context;
  return conditions === 'night' || liftSeconds > 4 ? 'night' : 'free';
}

/** Klizač 0..1 u jačinu; blago zakrivljeno jer uho glasnoću čuje logaritamski. */
export const volumeCurve = (x: number): number => Math.pow(clamp01(x), 1.5);

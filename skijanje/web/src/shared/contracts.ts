import type { LiftData, MountainData, PisteData, RaceData } from './mountain-types';

export interface Vec3 { x: number; y: number; z: number }

export type Lang = 'hr' | 'en';
export type Conditions = 'day' | 'sunset' | 'night' | 'snow';
export type Quality = 'low' | 'medium' | 'high';
export type CameraMode = 'first' | 'third';
export type Difficulty = 'easy' | 'medium' | 'hard';

// ---------------------------------------------------------------- planina

export interface SurfaceSample {
  /** Udio uređene podloge 0..1 (mekan prijelaz na rubu staze). */
  groomed: number;
  /** 0..1 dubok snijeg izvan staza. */
  powder: number;
  ice: number;
  rock: number;
  /** Metri do ruba staze, pozitivno na stazi (ograničeno na ±32). */
  sdf: number;
  /** Bočni pomak od osi staze u metrima. */
  lateral: number;
}

export interface Obstacle { x: number; y: number; z: number; radius: number; height: number; kind: 'tree' | 'rock' | 'prop' | 'tower' }

export interface PisteHit { piste: PisteData | null; /** 0..1 od vrha */ t: number; lateral: number; distance: number }

export interface IMountain {
  readonly data: MountainData;
  /** Visina snijega: B-spline + grbe + skakaonice. */
  height(x: number, z: number): number;
  /** Visina bez skakaonica; ovo crta mreža terena. */
  terrainHeight(x: number, z: number): number;
  normal(x: number, z: number, out: Vec3): Vec3;
  surface(x: number, z: number, out: SurfaceSample): SurfaceSample;
  /** Prepreke čiji krug siječe zadani krug; broj upisanih u `out` (polje se ponovno koristi). */
  obstacles(x: number, z: number, radius: number, out: Obstacle[]): number;
  nearestPiste(x: number, z: number, out: PisteHit): PisteHit;
  readonly raw: {
    /** Dekodirane ravnine za teksture i mreže. */
    heights: Float32Array; sdf: Uint8Array; ice: Uint8Array; rock: Uint8Array; forest: Uint8Array;
    lateral: Int16Array; far: Float32Array;
    /** x, z, vrsta, mjerilo, zakret, nijansa (0..1) po stablu odnosno stijeni. */
    trees: Float32Array; rocks: Float32Array;
  };
}

// ---------------------------------------------------------------- fizika

/** Namjere igrača; sve vrijednosti su već zaglađene ili sirove, fizika ih sama dodatno prigušuje. */
export interface SkiInput {
  /** -1 lijevo .. 1 desno. */
  steer: number;
  /** 0..1: jači rubnik, uži rez (carving). */
  edge: number;
  /** 0..1 plug. */
  wedge: number;
  /** 0..1 bočno kočenje (hokejsko zaustavljanje) u smjeru `steer`, odnosno zadnjeg zavoja. */
  brake: number;
  /** 0..1 spust u „jajetu“. */
  tuck: number;
  /** Zamah štapovima u ovom okviru, 0..1 (snaga). */
  pole: number;
  /** Drži se dok se skok priprema; skok nastaje otpuštanjem. */
  jump: boolean;
  /** -1 težina natrag .. 1 naprijed (VR); 0 u pregledniku. */
  foreAft: number;
}

export type SkierMode = 'ski' | 'air' | 'fallen' | 'lift';
export type FallReason = 'landing' | 'tree' | 'rock' | 'edge' | 'net' | 'prop';

export interface SkiPose {
  pos: Vec3; heading: number;
  /** Kut rubljenja, + desno. */
  edge: number;
  /** 0..1 udio opterećenja. */
  load: number;
}

export interface SkierState {
  mode: SkierMode;
  /** Točka na snijegu između skija. */
  pos: Vec3;
  vel: Vec3;
  /** Iznos brzine u m/s. */
  speed: number;
  /** Smjer skija (yaw) i nagib cijelog tijela u zavoju (+ desno). */
  heading: number;
  lean: number;
  /** Nagib skija prema naprijed (rad), iz terena ili leta. */
  pitch: number;
  roll: number;
  normal: Vec3;
  /** 0..1 stvarno stanje za animaciju. */
  tuck: number; wedge: number; crouch: number;
  /** Kut između skija i smjera gibanja, rad. */
  slip: number;
  /** Udio bočnog proklizavanja 0..1 i jačina carvinga 0..1, za zvuk, snijeg i tragove. */
  skid: number; carve: number;
  /** Okomito opterećenje u g (1 = mirno). */
  load: number;
  surface: SurfaceSample;
  airTime: number;
  /** Zadnji doskok: brzina udarca okomito na podlogu (m/s), 0 ako ga u koraku nije bilo. */
  landing: number;
  fallReason: FallReason | null;
  fallTime: number;
  /** Faza zamaha štapovima 0..1, 0 kad ga nema. */
  polePhase: number;
  left: SkiPose; right: SkiPose;
  distance: number;
}

export interface ISkierSim {
  readonly state: SkierState;
  reset(x: number, z: number, heading: number, speed?: number): void;
  /** Pomiče simulaciju za dt; iznutra koristi stalan korak 1/120 s. */
  update(dt: number, input: SkiInput): void;
  /** Ustajanje nakon pada (odmah moguće nakon `standUpDelay`). */
  recover(): void;
  /** Lift preuzima položaj; fizika miruje do `release`. */
  attach(pos: Vec3, heading: number): void;
  release(speed: number): void;
}

// ---------------------------------------------------------------- utrke

export type RacePhase = 'countdown' | 'running' | 'finished' | 'disqualified';

export interface Racer {
  id: string;
  name: string;
  /** Boja odijela 0xRRGGBB. */
  color: number;
  state: SkierState;
  nextGate: number;
  missed: number;
  /** Vrijeme s kaznama; null dok ne završi. */
  time: number | null;
  splits: number[];
}

export interface RaceSnapshot {
  race: RaceData;
  phase: RacePhase;
  /** Sekunde do starta u odbrojavanju. */
  countdown: number;
  elapsed: number;
  player: Racer;
  opponents: readonly Racer[];
  /** Razlika prema rekordu na zadnjem prolazu; null ako nema rekorda. */
  splitDelta: number | null;
  /** Trenutni poredak igrača (1 = prvi). */
  rank: number;
  ghost: { pos: Vec3; heading: number; lean: number; tuck: number } | null;
}

export type Medal = 'gold' | 'silver' | 'bronze' | null;

export interface RaceResult {
  raceId: string; time: number; missed: number; medal: Medal; rank: number; record: boolean; previousBest: number | null;
  standings: { name: string; time: number; missed: number; player: boolean }[];
  splits: number[];
}

export interface GhostTrack { raceId: string; time: number; /** 10 uzoraka u sekundi: x, y, z, heading, lean, tuck */ samples: Float32Array }

export type RaceEvent =
  | { type: 'beep'; final: boolean }
  | { type: 'gate'; index: number; ok: boolean }
  | { type: 'split'; index: number; time: number; delta: number | null }
  | { type: 'finish'; result: RaceResult };

export interface IRaceSession {
  readonly snapshot: RaceSnapshot;
  update(dt: number, player: SkierState): void;
  /** Događaji od zadnjeg poziva. */
  drainEvents(): RaceEvent[];
  /** Duh ove vožnje, nakon cilja. */
  recordedGhost(): GhostTrack | null;
  dispose(): void;
}

// ---------------------------------------------------------------- liftovi

export type LiftPhase = 'none' | 'queue' | 'boarding' | 'riding' | 'unloading';

export interface LiftRide {
  phase: LiftPhase;
  lift: LiftData | null;
  /** 0..1 od ukrcaja do iskrcaja. */
  progress: number;
  /** Preostalo sekundi vožnje. */
  remaining: number;
  /** Položaj stopala/skija igrača, položaj očiju i smjer sjedala; vrijedi kad je phase različit od 'none'. */
  feet: Vec3; eye: Vec3; heading: number;
  seated: boolean;
}

/** Lift čiji je ulaz blizu igrača, za poruku „Pritisnite E“. */
export interface LiftPrompt { lift: LiftData; distance: number }

// ---------------------------------------------------------------- sučelje, ulaz, postavke

export interface Settings {
  lang: Lang;
  quality: Quality | 'auto';
  camera: CameraMode;
  fov: number;
  master: number; music: number; effects: number;
  musicOn: boolean;
  conditions: Conditions;
  /** Pomoć pri skretanju i kočenju za početnike. */
  assist: boolean;
  invertY: boolean;
  touchSteer: 'buttons' | 'tilt';
  reducedMotion: boolean;
  units: 'kmh' | 'mph';
}

export type Screen = 'loading' | 'main' | 'free' | 'races' | 'lifts' | 'settings' | 'help' | 'pause' | 'results' | 'credits' | 'none';

export interface HudState {
  speed: number;
  altitude: number;
  drop: number;
  piste: PisteData | null;
  surface: 'groomed' | 'powder' | 'ice' | 'rock';
  mode: SkierMode;
  canRecover: boolean;
  liftPrompt: LiftPrompt | null;
  ride: LiftRide | null;
  race: RaceSnapshot | null;
  tutorial: { step: number; total: number; textKey: string; progress: number } | null;
  /** Položaj na karti -1..1. */
  mapX: number; mapZ: number; heading: number;
  fps: number;
  airTime: number;
}

export interface RecordEntry { time: number; medal: Medal; date: string }

/** Što sučelje smije tražiti od igre. */
export interface IGameApi {
  startFree(spawnId: string): void;
  startRace(raceId: string, difficulty: Difficulty, useGhost: boolean): void;
  startTutorial(): void;
  restart(): void;
  resume(): void;
  pause(): void;
  toMenu(): void;
  recover(): void;
  boardLift(): void;
  skipLift(): void;
  getSettings(): Settings;
  setSettings(patch: Partial<Settings>): void;
  records(): Record<string, RecordEntry>;
  clearRecords(): void;
  readonly mountain: MountainData | null;
}

export interface IUI {
  show(screen: Screen): void;
  readonly screen: Screen;
  setProgress(p: number, label?: string): void;
  updateHud(dt: number, hud: HudState): void;
  showResult(r: RaceResult, race: RaceData): void;
  /** Kratka poruka preko zaslona; `key` je ključ iz tekstovi.json. */
  toast(key: string, vars?: Record<string, string | number>): void;
  mountainReady(m: MountainData): void;
  dispose(): void;
}

export type ActionName = 'pause' | 'recover' | 'interact' | 'skip' | 'camera' | 'restart' | 'lookBack';

export interface IInput {
  /** Puni `out` trenutačnim namjerama iz tipkovnice, gamepada i dodira. */
  sample(dt: number, out: SkiInput): SkiInput;
  /** Slobodan pogled (rad), iz miša, desne palice ili povlačenja prstom. */
  readonly look: { yaw: number; pitch: number };
  /** Istina jednom po pritisku. */
  consume(action: ActionName): boolean;
  vibrate(strength: number, ms: number): void;
  readonly lastDevice: 'keyboard' | 'gamepad' | 'touch';
  setEnabled(on: boolean): void;
  dispose(): void;
}

// ---------------------------------------------------------------- zvuk

export interface AudioFrame {
  dt: number;
  skier: SkierState;
  conditions: Conditions;
  lift: LiftRide | null;
  /** Udaljenost do najbliže postaje ili stupa lifta (m). */
  liftDistance: number;
  paused: boolean;
}

export type SoundCue =
  | 'click' | 'beep' | 'beepFinal' | 'gate' | 'gateMiss' | 'finish' | 'medal' | 'fall' | 'land' | 'pole' | 'board' | 'unboard' | 'cheer' | 'jump';

export interface IAudio {
  /** Mora se pozvati iz korisničke geste. */
  unlock(): Promise<void>;
  update(f: AudioFrame): void;
  cue(name: SoundCue, volume?: number): void;
  applySettings(s: Settings): void;
  dispose(): void;
}
